import { cookies } from "next/headers";
import type { Database } from "../db/client";
import { SESSION_COOKIE, getSessionUser } from "./sessions";

// The signed-in user for server-rendered pages, read from the session cookie.
export async function getCurrentUserFromCookies(db: Database) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? getSessionUser(db, token) : null;
}
