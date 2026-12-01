import { getSession } from "next-auth/react";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export async function apiFetch(path, options = {}, authenticated = true) {
  const headers = new Headers(options.headers || {});
  const session = authenticated ? await getSession() : null;
  const token = session?.apiToken;

  if (authenticated && token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  return fetch(`${BASE_URL}${path}`, { ...options, headers });
}

export async function readApiError(response, fallback) {
  const result = await response.json().catch(() => null);
  return new Error(result?.error || fallback);
}
