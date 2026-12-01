import { getSession } from "next-auth/react";

export async function getSessionUser() {
  return (await getSession())?.user ?? null;
}

export async function getUserId() {
  return (await getSessionUser())?.id ?? null;
}
