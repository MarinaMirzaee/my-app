import { apiFetch, readApiError } from "./client.js";

export async function getNotifications() {
  const res = await apiFetch("/notifications");
  if (!res.ok) throw await readApiError(res, "Failed to load notifications.");
  return res.json();
}

export async function markNotificationRead(id) {
  const res = await apiFetch(`/notifications/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
  });
  if (!res.ok) throw await readApiError(res, "Failed to mark notification as read.");
  return res.json();
}
