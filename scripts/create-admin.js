import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { resolve } from "node:path";

const databasePath = resolve(process.cwd(), "db.json");
const iterations = 210_000;

function hashPassword(password, salt) {
  return pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");
}

const rl = createInterface({ input, output });
const email = (process.env.ADMIN_EMAIL || await rl.question("Admin email: "))
  .trim()
  .toLowerCase();
const name = (process.env.ADMIN_NAME || await rl.question("Admin name: ")).trim();
const password = process.env.ADMIN_PASSWORD || await rl.question("Admin password: ");
rl.close();

if (!email || !name || password.length < 8) {
  throw new Error("Email and name are required; password must be at least 8 characters.");
}

const database = JSON.parse(readFileSync(databasePath, "utf8"));
const existing = database.users.find((user) => user.email.toLowerCase() === email);

if (existing) {
  existing.name = name;
  existing.role = "admin";
  const salt = randomBytes(16).toString("hex");
  existing.passwordSalt = salt;
  existing.passwordHash = hashPassword(password, salt);
  console.log(`Migrated ${email} to admin.`);
} else {
  const salt = randomBytes(16).toString("hex");
  database.users.push({
    id: randomUUID(),
    name,
    email,
    role: "admin",
    passwordSalt: salt,
    passwordHash: hashPassword(password, salt),
  });
  console.log(`Created admin ${email}.`);
}

writeFileSync(databasePath, `${JSON.stringify(database, null, 2)}\n`);
