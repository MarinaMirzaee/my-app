import { apiFetch, readApiError } from "./client.js";

export async function getComments(taskId) {
  const res = await apiFetch(`/tasks/${taskId}/comments`);
  if (!res.ok) throw await readApiError(res, "Could not load comments.");
  return res.json();
}

export async function createComment(taskId, body) {
  const res = await apiFetch(`/tasks/${taskId}/comments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw await readApiError(res, "Could not add comment.");
  return res.json();
}

export async function deleteComment(taskId, commentId) {
  const res = await apiFetch(`/tasks/${taskId}/comments/${commentId}`, { method: "DELETE" });
  if (!res.ok) throw await readApiError(res, "Could not delete comment.");
}
