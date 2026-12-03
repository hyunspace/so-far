import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "../db/client";
import { sessions, users } from "../db/schema";
import { getAppEnv } from "./env";
import type { User } from "./users";

export const SESSION_COOKIE = "sf_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

// The cookie carries 256 random bits; only its hash is stored.
export async function createSession(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db
    .insert(sessions)
    .values({ userId, tokenHash: hashToken(token), expiresAt });
  return { token, expiresAt };
}

// Suspended or withdrawn accounts cannot authenticate even with a live session.
export async function getSessionUser(
  db: Database,
  token: string,
  now: Date = new Date(),
): Promise<User | null> {
  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, now),
        eq(users.status, "ACTIVE"),
      ),
    );
  return row?.user ?? null;
}

export async function revokeSession(db: Database, token: string) {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

export async function revokeAllSessions(db: Database, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=") || null;
  }
  return null;
}

// HttpOnly keeps scripts away from the token; SameSite=Lax blocks cross-site
// POSTs; Secure is required outside local development.
function cookieAttributes(secure: boolean): string {
  return `Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function sessionCookie(
  token: string,
  expiresAt: Date,
  secure: boolean = getAppEnv() === "production",
): string {
  return `${SESSION_COOKIE}=${token}; ${cookieAttributes(secure)}; Expires=${expiresAt.toUTCString()}`;
}

export function clearedSessionCookie(
  secure: boolean = getAppEnv() === "production",
): string {
  return `${SESSION_COOKIE}=; ${cookieAttributes(secure)}; Max-Age=0`;
}

export async function getCurrentUser(
  db: Database,
  request: Request,
): Promise<User | null> {
  const token = readSessionToken(request);
  return token ? getSessionUser(db, token) : null;
}
