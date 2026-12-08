import { createHmac, pbkdf2Sync, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATABASE_PATH = resolve(ROOT, "data", "projecthub.sqlite");
const HASH_ITERATIONS = 210_000;
const TOKEN_LIFETIME_MS = 12 * 60 * 60 * 1000;
const VALID_PRIORITIES = new Set(["low", "medium", "high"]);
const VALID_STATUSES = new Set(["todo", "in-progress", "done"]);

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function followersOf(item) {
  return Array.isArray(item.followers) ? item.followers : [];
}

function toggleFollower(item, userId) {
  const followers = followersOf(item);
  item.followers = followers.includes(userId)
    ? followers.filter((id) => id !== userId)
    : [...followers, userId];
}

function notify(database, { actorId, entityType, entityId, title, message, followers = [] }) {
  const recipients = new Set([
    ...database.users.filter((user) => user.role === "admin").map((user) => user.id),
    ...followers,
  ]);
  recipients.delete(actorId);
  for (const userId of recipients) {
    database.notifications.push({
      id: randomUUID(),
      userId,
      entityType,
      entityId: String(entityId),
      title,
      message,
      createdAt: new Date().toISOString(),
      readAt: null,
    });
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function readBody(request) {
  return new Promise((resolveBody, reject) => {
    let body = "";

    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(Object.assign(new Error("Request body is too large."), { status: 413 }));
        request.destroy();
      }
    });

    request.on("end", () => {
      if (!body) {
        resolveBody({});
        return;
      }

      try {
        resolveBody(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON."), { status: 400 }));
      }
    });

    request.on("error", reject);
  });
}

function makeToken(userId, secret) {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Date.now() + TOKEN_LIFETIME_MS }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");

  return `${payload}.${signature}`;
}

function readToken(token, secret) {
  if (!token) {
    return null;
  }

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) {
    return null;
  }

  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }

  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof data.sub === "string" && data.exp > Date.now() ? data.sub : null;
  } catch {
    return null;
  }
}

function createPasswordHash(password, salt) {
  return pbkdf2Sync(password, Buffer.from(salt, "hex"), HASH_ITERATIONS, 32, "sha256").toString("hex");
}

function verifyPassword(password, user) {
  const stored = Buffer.from(user.passwordHash || "", "hex");
  const calculated = Buffer.from(createPasswordHash(password, user.passwordSalt || ""), "hex");

  return stored.length === calculated.length && timingSafeEqual(stored, calculated);
}

function getId(records) {
  return records.reduce(
    (max, record) => (Number.isInteger(record.id) ? Math.max(max, record.id) : max),
    0,
  ) + 1;
}

function isValidName(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function createApiServer({
  databasePath = DEFAULT_DATABASE_PATH,
  sessionSecret = process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
} = {}) {
  const isJsonDatabase = databasePath.toLowerCase().endsWith(".json");
  let database;
  let sqlite;

  if (isJsonDatabase) {
    if (!existsSync(databasePath)) throw new Error(`Database file not found: ${databasePath}`);
    database = JSON.parse(readFileSync(databasePath, "utf8"));
  } else {
    mkdirSync(dirname(databasePath), { recursive: true });
    sqlite = new DatabaseSync(databasePath);
    sqlite.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL, passwordSalt TEXT NOT NULL, passwordHash TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, title TEXT NOT NULL, owner TEXT NOT NULL, members TEXT NOT NULL DEFAULT '[]', createdAt TEXT, updatedAt TEXT, completedAt TEXT);
      CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, title TEXT NOT NULL, projectId INTEGER NOT NULL, parentId INTEGER, priority TEXT, status TEXT, assignee TEXT, createdBy TEXT, createdAt TEXT, updatedAt TEXT, completedAt TEXT, dueDate TEXT, followers TEXT NOT NULL DEFAULT '[]');
      CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, userId TEXT NOT NULL, type TEXT, title TEXT, message TEXT, read INTEGER NOT NULL DEFAULT 0, createdAt TEXT);
      CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, taskId INTEGER NOT NULL, authorId TEXT NOT NULL, body TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
    `);
    for (const statement of [
      "ALTER TABLE notifications ADD COLUMN entityType TEXT",
      "ALTER TABLE notifications ADD COLUMN entityId TEXT",
      "ALTER TABLE notifications ADD COLUMN readAt TEXT",
    ]) {
      try { sqlite.exec(statement); } catch (error) { if (!String(error.message).includes("duplicate column")) throw error; }
    }
    try { sqlite.exec("ALTER TABLE comments ADD COLUMN mentions TEXT NOT NULL DEFAULT '[]'"); } catch (error) { if (!String(error.message).includes("duplicate column")) throw error; }
    const count = sqlite.prepare("SELECT COUNT(*) AS count FROM users").get().count;
    if (count === 0 && existsSync(resolve(ROOT, "db.json"))) {
      database = JSON.parse(readFileSync(resolve(ROOT, "db.json"), "utf8"));
    } else {
      const readRows = (table, columns, jsonColumns = []) => sqlite.prepare(`SELECT ${columns.join(", ")} FROM ${table}`).all().map((row) => {
        const result = { ...row };
        for (const column of jsonColumns) result[column] = JSON.parse(result[column] || "[]");
        return result;
      });
      database = {
        users: readRows("users", ["id", "name", "email", "role", "passwordSalt", "passwordHash"]),
        projects: readRows("projects", ["id", "title", "owner", "members", "createdAt", "updatedAt", "completedAt"], ["members"]),
        tasks: readRows("tasks", ["id", "title", "projectId", "parentId", "priority", "status", "assignee", "createdBy", "createdAt", "updatedAt", "completedAt", "dueDate", "followers"], ["followers"]),
        notifications: readRows("notifications", ["id", "userId", "entityType", "entityId", "title", "message", "readAt", "createdAt"]),
        comments: readRows("comments", ["id", "taskId", "authorId", "body", "mentions", "createdAt", "updatedAt"], ["mentions"]),
      };
    }
  }
  if (!Array.isArray(database.users) || !Array.isArray(database.projects) || !Array.isArray(database.tasks)) {
    throw new Error("Database must contain users, projects, and tasks arrays.");
  }
  if (!Array.isArray(database.notifications)) database.notifications = [];
  if (!Array.isArray(database.comments)) database.comments = [];

  function persist() {
    if (isJsonDatabase) {
      writeFileSync(databasePath, `${JSON.stringify(database, null, 2)}\n`, "utf8");
      return;
    }
    sqlite.exec("BEGIN TRANSACTION;");
    try {
      sqlite.exec("DELETE FROM users; DELETE FROM projects; DELETE FROM tasks; DELETE FROM notifications; DELETE FROM comments;");
      const insert = (table, columns, rows, jsonColumns = []) => {
        const statement = sqlite.prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`);
        for (const row of rows || []) statement.run(...columns.map((column) => jsonColumns.includes(column) ? JSON.stringify(row[column] ?? []) : row[column] ?? null));
      };
      insert("users", ["id", "name", "email", "role", "passwordSalt", "passwordHash"], database.users);
      insert("projects", ["id", "title", "owner", "members", "createdAt", "updatedAt", "completedAt"], database.projects, ["members"]);
      insert("tasks", ["id", "title", "projectId", "parentId", "priority", "status", "assignee", "createdBy", "createdAt", "updatedAt", "completedAt", "dueDate", "followers"], database.tasks, ["followers"]);
      insert("notifications", ["id", "userId", "entityType", "entityId", "title", "message", "readAt", "createdAt"], database.notifications);
      insert("comments", ["id", "taskId", "authorId", "body", "mentions", "createdAt", "updatedAt"], database.comments, ["mentions"]);
      sqlite.exec("COMMIT;");
    } catch (error) {
      sqlite.exec("ROLLBACK;");
      throw error;
    }
  }

  if (!isJsonDatabase) persist();

  function getUserById(id) {
    return database.users.find((user) => user.id === id);
  }

  function getProjectById(id) {
    return database.projects.find((project) => String(project.id) === id);
  }

  function canAccessProject(user, project) {
    return user.role === "admin" ||
      project.owner === user.id ||
      (Array.isArray(project.members) && project.members.includes(user.id));
  }

  function canManageProject(user, project) {
    return user.role === "admin" || project.owner === user.id;
  }

  function validateMembers(members) {
    if (!Array.isArray(members) || members.some((id) => !database.users.some((user) => user.id === id))) {
      fail(400, "Every project member must be a registered user.");
    }

    return members;
  }

  function validateTask(data, currentTask = null) {
    const projectId = Number(data.projectId ?? currentTask?.projectId);
    const project = database.projects.find((item) => item.id === projectId);

    if (!Number.isInteger(projectId) || !project) {
      fail(400, "A valid project is required.");
    }

    if (typeof data.title === "string" && !data.title.trim()) {
      fail(400, "Task title cannot be empty.");
    }

    const priority = data.priority ?? currentTask?.priority;
    const status = data.status ?? currentTask?.status;
    if (!VALID_PRIORITIES.has(priority) || !VALID_STATUSES.has(status)) {
      fail(400, "Task priority or status is invalid.");
    }

    const assignee = data.assignee ?? currentTask?.assignee;
    if (!database.users.some((user) => user.id === assignee)) {
      fail(400, "The selected assignee is not a registered user.");
    }

    const parentId = data.parentId === undefined ? currentTask?.parentId : data.parentId;
    let normalizedParentId = null;
    if (parentId !== null && parentId !== undefined) {
      const parent = database.tasks.find((task) => String(task.id) === String(parentId));
      if (!parent || parent.projectId !== projectId || parent.parentId !== null) {
        fail(400, "A parent task must be a main task in the same project.");
      }
      normalizedParentId = parent.id;
    }

    return { project, projectId, assignee, parentId: normalizedParentId };
  }

  async function handle(request, response) {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");

    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }

    const url = new URL(request.url, "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const method = request.method;

    if (method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { status: "ok" });
      return;
    }

    if (method === "POST" && (url.pathname === "/auth/register" || url.pathname === "/auth/login")) {
      const body = await readBody(request);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";

      if (!email || !password) {
        fail(400, "Email and password are required.");
      }

      let user;
      if (url.pathname === "/auth/register") {
        if (!isValidName(body.name) || password.length < 8) {
          fail(400, "A name and a password of at least 8 characters are required.");
        }
        if (database.users.some((item) => item.email.toLowerCase() === email)) {
          fail(409, "An account with this email already exists.");
        }

        const passwordSalt = randomBytes(16).toString("hex");
        user = {
          id: randomUUID(),
          name: body.name.trim(),
          email,
          role: "user",
          passwordSalt,
          passwordHash: createPasswordHash(password, passwordSalt),
        };
        database.users.push(user);
        persist();
      } else {
        user = database.users.find((item) => item.email.toLowerCase() === email);
        if (!user || !verifyPassword(password, user)) {
          fail(401, "Invalid email or password.");
        }
      }

      sendJson(response, 200, { user: publicUser(user), token: makeToken(user.id, sessionSecret) });
      return;
    }

    const token = request.headers.authorization?.startsWith("Bearer ")
      ? request.headers.authorization.slice(7)
      : null;
    const userId = readToken(token, sessionSecret);
    const user = userId ? getUserById(userId) : null;
    if (!user) {
      fail(401, "Sign in is required.");
    }

    if (parts[0] === "notifications") {
      if (method === "GET" && parts.length === 1) {
        sendJson(response, 200, database.notifications
          .filter((notification) => notification.userId === user.id)
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
        return;
      }
      if (method === "PATCH" && parts.length === 3 && parts[2] === "read") {
        const notification = database.notifications.find(
          (item) => item.id === parts[1] && item.userId === user.id,
        );
        if (!notification) fail(404, "Notification not found.");
        notification.readAt = new Date().toISOString();
        persist();
        sendJson(response, 200, notification);
        return;
      }
      fail(404, "Not found.");
    }

    if (method === "GET" && url.pathname === "/auth/me") {
      sendJson(response, 200, publicUser(user));
      return;
    }

    if (parts[0] === "users") {
      if (method === "GET" && parts.length === 1) {
        sendJson(response, 200, database.users.map(publicUser));
        return;
      }
      if (method === "GET" && parts.length === 2) {
        const found = getUserById(parts[1]);
        if (!found) fail(404, "User not found.");
        sendJson(response, 200, publicUser(found));
        return;
      }
      if (method === "PATCH" && parts.length === 3 && parts[2] === "role") {
        if (user.role !== "admin") fail(403, "Only an admin can change user roles.");
        const target = getUserById(parts[1]);
        if (!target) fail(404, "User not found.");
        const body = await readBody(request);
        if (body.role !== "admin" && body.role !== "user") {
          fail(400, "Role must be either user or admin.");
        }
        if (target.id === user.id && body.role !== "admin") {
          fail(400, "You cannot remove your own admin role.");
        }
        if (target.role === "admin" && body.role === "user" && database.users.filter((item) => item.role === "admin").length === 1) {
          fail(400, "At least one admin account must remain.");
        }
        target.role = body.role;
        persist();
        sendJson(response, 200, publicUser(target));
        return;
      }
      if (method === "PATCH" && parts.length === 2) {
        if (parts[1] !== user.id) fail(403, "You can only update your own account.");
        const body = await readBody(request);
        if (body.role !== undefined || body.passwordHash !== undefined || body.passwordSalt !== undefined || body.id !== undefined) {
          fail(400, "Account role and credentials cannot be changed here.");
        }
        if (body.name !== undefined && typeof body.name !== "string") fail(400, "Name must be text.");
        if (body.email !== undefined && typeof body.email !== "string") fail(400, "Email must be text.");
        const name = body.name === undefined ? user.name : body.name.trim();
        const email = body.email === undefined ? user.email : body.email.trim().toLowerCase();
        if (!isValidName(name) || !email) fail(400, "Name and email are required.");
        if (database.users.some((item) => item.id !== user.id && item.email.toLowerCase() === email)) {
          fail(409, "An account with this email already exists.");
        }
        user.name = name;
        user.email = email;
        persist();
        sendJson(response, 200, publicUser(user));
        return;
      }
      fail(404, "Not found.");
    }

    if (parts[0] === "projects") {
      if (method === "GET" && parts.length === 1) {
        const projects = user.role === "admin"
          ? database.projects
          : database.projects.filter((project) => canAccessProject(user, project));
        sendJson(response, 200, projects);
        return;
      }

      if (parts.length === 2 && method === "GET") {
        const project = getProjectById(parts[1]);
        if (!project) fail(404, "Project not found.");
        if (!canAccessProject(user, project)) fail(403, "You do not have permission to view this project.");
        sendJson(response, 200, project);
        return;
      }

      if (parts.length === 1 && method === "POST") {
        const body = await readBody(request);
        if (!isValidName(body.title)) fail(400, "Project title is required.");
        const project = {
          id: getId(database.projects),
          title: body.title.trim(),
          owner: user.id,
          members: validateMembers(body.members ?? []),
          createdAt: body.createdAt || new Date().toISOString(),
          updatedAt: body.updatedAt || new Date().toISOString(),
          completedAt: body.completedAt ?? null,
          followers: [user.id],
        };
        database.projects.push(project);
        notify(database, {
          actorId: user.id,
          entityType: "project",
          entityId: project.id,
          title: "New project",
          message: `${user.name} created project “${project.title}”.`,
          followers: project.followers,
        });
        persist();
        sendJson(response, 201, project);
        return;
      }

      if (parts.length === 2 && (method === "PATCH" || method === "DELETE")) {
        const project = getProjectById(parts[1]);
        if (!project) fail(404, "Project not found.");
        if (!canManageProject(user, project)) fail(403, "You do not have permission to manage this project.");

        if (method === "PATCH") {
          const body = await readBody(request);
          if (body.owner !== undefined || body.id !== undefined) fail(400, "Project ownership cannot be changed.");
          if (body.title !== undefined) {
            if (!isValidName(body.title)) fail(400, "Project title is required.");
            project.title = body.title.trim();
          }
          if (body.members !== undefined) project.members = validateMembers(body.members);
          if (body.updatedAt !== undefined) project.updatedAt = body.updatedAt;
          if (body.completedAt !== undefined) project.completedAt = body.completedAt;
          notify(database, {
            actorId: user.id,
            entityType: "project",
            entityId: project.id,
            title: "Project updated",
            message: `${user.name} updated project “${project.title}”.`,
            followers: followersOf(project),
          });
          persist();
          sendJson(response, 200, project);
          return;
        }

        notify(database, {
          actorId: user.id,
          entityType: "project",
          entityId: project.id,
          title: "Project deleted",
          message: `${user.name} deleted project “${project.title}”.`,
          followers: followersOf(project),
        });
        database.tasks = database.tasks.filter((task) => task.projectId !== project.id);
        database.projects = database.projects.filter((item) => item.id !== project.id);
        persist();
        sendJson(response, 200, {});
        return;
      }

      if (parts.length === 3 && parts[2] === "follow" && method === "POST") {
        const project = getProjectById(parts[1]);
        if (!project) fail(404, "Project not found.");
        if (!canAccessProject(user, project)) fail(403, "You do not have permission to follow this project.");
        toggleFollower(project, user.id);
        persist();
        sendJson(response, 200, project);
        return;
      }

      fail(404, "Not found.");
    }

    if (parts[0] === "tasks") {
      if (parts.length >= 3 && parts[2] === "comments") {
        const task = database.tasks.find((item) => String(item.id) === parts[1]);
        if (!task) fail(404, "Task not found.");
        const project = database.projects.find((item) => item.id === task.projectId);
        if (!project || !canAccessProject(user, project)) fail(403, "You do not have permission to view this task.");
        if (method === "GET" && parts.length === 3) {
          sendJson(response, 200, database.comments.filter((comment) => comment.taskId === task.id).map((comment) => ({
            ...comment,
            author: publicUser(getUserById(comment.authorId)),
          })));
          return;
        }
        if (method === "POST" && parts.length === 3) {
          const body = await readBody(request);
          if (typeof body.body !== "string" || !body.body.trim()) fail(400, "Comment cannot be empty.");
          const now = new Date().toISOString();
          const mentionTokens = [...new Set((body.body.match(/@[a-zA-Z0-9._-]+/g) || []).map((token) => token.slice(1).toLowerCase()))];
          const mentionedUsers = database.users.filter((candidate) =>
            mentionTokens.includes(candidate.email.split("@")[0].toLowerCase()) &&
            canAccessProject(candidate, project),
          );
          const comment = { id: randomUUID(), taskId: task.id, authorId: user.id, body: body.body.trim(), mentions: mentionedUsers.map((candidate) => candidate.id), createdAt: now, updatedAt: now };
          database.comments.push(comment);
          for (const mentioned of mentionedUsers) {
            if (mentioned.id !== user.id) database.notifications.push({ id: randomUUID(), userId: mentioned.id, entityType: "task-comment", entityId: String(task.id), title: "You were mentioned", message: `${user.name} mentioned you in a comment on “${task.title}”.`, createdAt: now, readAt: null });
          }
          persist();
          sendJson(response, 201, { ...comment, author: publicUser(user) });
          return;
        }
        if (method === "DELETE" && parts.length === 4) {
          const comment = database.comments.find((item) => item.id === parts[3] && item.taskId === task.id);
          if (!comment) fail(404, "Comment not found.");
          if (comment.authorId !== user.id && user.role !== "admin") fail(403, "You can only delete your own comments.");
          database.comments = database.comments.filter((item) => item.id !== comment.id);
          persist();
          sendJson(response, 200, {});
          return;
        }
        fail(404, "Not found.");
      }
      if (method === "GET" && parts.length === 1) {
        const projects = database.projects.filter((project) => canAccessProject(user, project));
        const projectIds = new Set(projects.map((project) => project.id));
        sendJson(response, 200, database.tasks
          .filter((task) => projectIds.has(task.projectId))
          .map((task) => ({
            ...task,
            followers: [...new Set([...followersOf(task), ...followersOf(database.projects.find((project) => project.id === task.projectId))])],
          })));
        return;
      }

      if (parts.length === 2 && method === "GET") {
        const task = database.tasks.find((item) => String(item.id) === parts[1]);
        if (!task) fail(404, "Task not found.");
        const project = database.projects.find((item) => item.id === task.projectId);
        if (!project || !canAccessProject(user, project)) fail(403, "You do not have permission to view this task.");
        sendJson(response, 200, task);
        return;
      }

      if (parts.length === 1 && method === "POST") {
        const body = await readBody(request);
        const { project, projectId, assignee, parentId } = validateTask(body);
        if (!canAccessProject(user, project)) fail(403, "You do not have permission to add tasks to this project.");
        if (!isValidName(body.title)) fail(400, "Task title is required.");
        const task = {
          id: getId(database.tasks),
          title: body.title.trim(),
          priority: body.priority,
          status: body.status,
          projectId,
          assignee,
          parentId,
          createdBy: user.id,
          dueDate: body.dueDate ?? null,
          createdAt: body.createdAt || new Date().toISOString(),
          updatedAt: body.updatedAt || new Date().toISOString(),
          completedAt: body.completedAt ?? null,
          followers: [...new Set([user.id, ...followersOf(project)])],
        };
        database.tasks.push(task);
        notify(database, {
          actorId: user.id,
          entityType: "task",
          entityId: task.id,
          title: "New task",
          message: `${user.name} created task “${task.title}”.`,
          followers: [...new Set([...followersOf(task), ...followersOf(project)])],
        });
        persist();
        sendJson(response, 201, task);
        return;
      }

      if (parts.length === 2 && method === "PATCH") {
        const task = database.tasks.find((item) => String(item.id) === parts[1]);
        if (!task) fail(404, "Task not found.");
        const currentProject = database.projects.find((item) => item.id === task.projectId);
        if (!currentProject || !canAccessProject(user, currentProject)) fail(403, "You do not have permission to edit this task.");
        const body = await readBody(request);
        if (body.id !== undefined || body.createdBy !== undefined) fail(400, "Task identity and creator cannot be changed.");
        const { project, projectId, assignee, parentId } = validateTask(body, task);
        if (!canAccessProject(user, project)) fail(403, "You do not have permission to move tasks to this project.");
        if (body.title !== undefined) {
          if (!isValidName(body.title)) fail(400, "Task title is required.");
          task.title = body.title.trim();
        }
        for (const key of ["priority", "status", "dueDate", "createdAt", "updatedAt", "completedAt"]) {
          if (body[key] !== undefined) task[key] = body[key];
        }
        task.projectId = projectId;
        task.assignee = assignee;
        task.parentId = parentId;
        notify(database, {
          actorId: user.id,
          entityType: "task",
          entityId: task.id,
          title: "Task updated",
          message: `${user.name} updated task “${task.title}”.`,
          followers: [...new Set([...followersOf(task), ...followersOf(project)])],
        });
        persist();
        sendJson(response, 200, task);
        return;
      }

      if (parts.length === 2 && method === "DELETE") {
        const task = database.tasks.find((item) => String(item.id) === parts[1]);
        if (!task) fail(404, "Task not found.");
        const project = database.projects.find((item) => item.id === task.projectId);
        if (!project || !canAccessProject(user, project)) fail(403, "You do not have permission to delete this task.");

        const idsToDelete = new Set([task.id]);
        let changed = true;
        while (changed) {
          changed = false;
          for (const child of database.tasks) {
            if (idsToDelete.has(child.parentId) && !idsToDelete.has(child.id)) {
              idsToDelete.add(child.id);
              changed = true;
            }
          }
        }
        notify(database, {
          actorId: user.id,
          entityType: "task",
          entityId: task.id,
          title: "Task deleted",
          message: `${user.name} deleted task “${task.title}”.`,
          followers: [...new Set([...followersOf(task), ...followersOf(project)])],
        });
        database.tasks = database.tasks.filter((item) => !idsToDelete.has(item.id));
        persist();
        sendJson(response, 200, {});
        return;
      }

      if (parts.length === 3 && parts[2] === "follow" && method === "POST") {
        const task = database.tasks.find((item) => String(item.id) === parts[1]);
        if (!task) fail(404, "Task not found.");
        const project = database.projects.find((item) => item.id === task.projectId);
        if (!project || !canAccessProject(user, project)) fail(403, "You do not have permission to follow this task.");
        toggleFollower(task, user.id);
        persist();
        sendJson(response, 200, {
          ...task,
          followers: [...new Set([...followersOf(task), ...followersOf(project)])],
        });
        return;
      }

      fail(404, "Not found.");
    }

    fail(404, "Not found.");
  }

  return createServer((request, response) => {
    handle(request, response).catch((error) => {
      if (response.headersSent || response.destroyed) {
        console.error(error);
        return;
      }
      const status = Number.isInteger(error.status) ? error.status : 500;
      if (status === 500) console.error(error);
      sendJson(response, status, { error: status === 500 ? "Internal server error." : error.message });
    });
  });
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3001);
  createApiServer().listen(port, () => {
    console.log(`ProjectHub API listening on http://localhost:${port}`);
  });
}
