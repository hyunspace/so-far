import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleDevLogin, handleLogout } from "@/server/auth/handlers";
import {
  createSession,
  getCurrentUser,
  getSessionUser,
  revokeAllSessions,
  revokeSession,
} from "@/server/auth/sessions";
import { createUserWithIdentity, findUserByIdentity } from "@/server/auth/users";
import * as schema from "@/server/db/schema";
import { createUser, db, pool, resetData, setupDatabase } from "./helpers";

beforeAll(setupDatabase);
beforeEach(resetData);
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

const identity = {
  issuer: "https://issuer.example/pool",
  subject: "sub-1",
  provider: "Google",
  nickname: "reader",
  preferredLanguage: "ko" as const,
};

describe("user identity mapping", () => {
  it("creates a user once and returns the same user on later logins", async () => {
    const first = await createUserWithIdentity(db, identity);
    const second = await createUserWithIdentity(db, { ...identity, nickname: "changed" });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.user.id).toBe(first.user.id);
    expect(second.user.nickname).toBe("reader");
  });

  it("creates exactly one user when the first login races", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => createUserWithIdentity(db, identity)),
    );
    expect(new Set(results.map((r) => r.user.id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await db.select().from(schema.users)).toHaveLength(1);
    expect(await db.select().from(schema.userIdentities)).toHaveLength(1);
  });

  it("keeps the same subject from different issuers as separate users", async () => {
    const a = await createUserWithIdentity(db, identity);
    const b = await createUserWithIdentity(db, { ...identity, issuer: "https://other.example" });
    expect(b.user.id).not.toBe(a.user.id);
  });

  it("returns null for an unknown identity", async () => {
    expect(await findUserByIdentity(db, "x", "y")).toBeNull();
  });
});

describe("sessions", () => {
  it("authenticates a valid token and stores only its hash", async () => {
    const user = await createUser();
    const { token } = await createSession(db, user.id);
    expect((await getSessionUser(db, token))?.id).toBe(user.id);

    const rows = await db.select().from(schema.sessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).not.toContain(token);
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects unknown and expired tokens", async () => {
    const user = await createUser();
    expect(await getSessionUser(db, "does-not-exist")).toBeNull();
    const { token, expiresAt } = await createSession(db, user.id);
    expect(await getSessionUser(db, token, new Date(expiresAt.getTime() + 1))).toBeNull();
  });

  it("stops authenticating suspended and withdrawn accounts", async () => {
    const user = await createUser();
    const { token } = await createSession(db, user.id);
    for (const status of ["SUSPENDED", "WITHDRAWN"]) {
      await db.update(schema.users).set({ status }).where(eq(schema.users.id, user.id));
      expect(await getSessionUser(db, token)).toBeNull();
    }
    await db.update(schema.users).set({ status: "ACTIVE" }).where(eq(schema.users.id, user.id));
    expect(await getSessionUser(db, token)).not.toBeNull();
  });

  it("revokes one session or all sessions of a user", async () => {
    const user = await createUser();
    const a = await createSession(db, user.id);
    const b = await createSession(db, user.id);
    await revokeSession(db, a.token);
    expect(await getSessionUser(db, a.token)).toBeNull();
    expect(await getSessionUser(db, b.token)).not.toBeNull();
    await revokeAllSessions(db, user.id);
    expect(await getSessionUser(db, b.token)).toBeNull();
  });

  it("does not let one user's token authenticate as another", async () => {
    const a = await createUser();
    const b = await createUser();
    const { token } = await createSession(db, a.id);
    expect((await getSessionUser(db, token))?.id).toBe(a.id);
    expect((await getSessionUser(db, token))?.id).not.toBe(b.id);
  });
});

describe("dev login and logout handlers", () => {
  const origin = "http://localhost:3000";
  const login = (body: unknown, headers: Record<string, string> = { origin }) =>
    new Request(`${origin}/api/v1/dev/login`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  it("is unavailable in production and creates nothing", async () => {
    vi.stubEnv("APP_ENV", "production");
    const res = await handleDevLogin(login({ nickname: "mallory" }), db);
    expect(res.status).toBe(404);
    expect(await db.select().from(schema.users)).toHaveLength(0);
    expect(await db.select().from(schema.sessions)).toHaveLength(0);
  });

  it("is unavailable when APP_ENV is missing", async () => {
    vi.stubEnv("APP_ENV", "");
    expect((await handleDevLogin(login({ nickname: "mallory" }), db)).status).toBe(404);
  });

  it("logs in, sets a hardened cookie, and reuses the same user", async () => {
    vi.stubEnv("APP_ENV", "development");
    const res = await handleDevLogin(login({ nickname: "Alice", preferredLanguage: "en" }), db);
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");

    const again = await handleDevLogin(login({ nickname: "alice" }), db);
    const firstBody = (await res.json()) as { user: { id: string; preferredLanguage: string } };
    const secondBody = (await again.json()) as { user: { id: string } };
    expect(secondBody.user.id).toBe(firstBody.user.id);
    expect(firstBody.user.preferredLanguage).toBe("en");
    expect(await db.select().from(schema.users)).toHaveLength(1);
  });

  it("rejects cross-origin and missing-origin requests", async () => {
    vi.stubEnv("APP_ENV", "development");
    const evil = await handleDevLogin(login({ nickname: "a" }, { origin: "https://evil.example" }), db);
    expect(evil.status).toBe(403);
    const none = await handleDevLogin(login({ nickname: "a" }, {}), db);
    expect(none.status).toBe(403);
    expect(await db.select().from(schema.users)).toHaveLength(0);
  });

  it("validates the nickname", async () => {
    vi.stubEnv("APP_ENV", "development");
    for (const nickname of ["", "   ", "x".repeat(51), 5, null]) {
      expect((await handleDevLogin(login({ nickname }), db)).status).toBe(400);
    }
    const bad = new Request(`${origin}/api/v1/dev/login`, {
      method: "POST",
      headers: { origin },
      body: "not json",
    });
    expect((await handleDevLogin(bad, db)).status).toBe(400);
  });

  it("refuses to log in a suspended account", async () => {
    vi.stubEnv("APP_ENV", "development");
    const res = await handleDevLogin(login({ nickname: "bob" }), db);
    const { user } = (await res.json()) as { user: { id: string } };
    await db.update(schema.users).set({ status: "SUSPENDED" }).where(eq(schema.users.id, user.id));
    expect((await handleDevLogin(login({ nickname: "bob" }), db)).status).toBe(403);
  });

  it("logout revokes the session so the cookie stops working", async () => {
    vi.stubEnv("APP_ENV", "development");
    const res = await handleDevLogin(login({ nickname: "carol" }), db);
    const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
    const withCookie = (method: string, headers: Record<string, string> = {}) =>
      new Request(`${origin}/api/v1/auth/logout`, { method, headers: { cookie, ...headers } });

    expect(await getCurrentUser(db, withCookie("GET"))).not.toBeNull();
    const crossSite = await handleLogout(withCookie("POST", { origin: "https://evil.example" }), db);
    expect(crossSite.status).toBe(403);
    expect(await getCurrentUser(db, withCookie("GET"))).not.toBeNull();

    const out = await handleLogout(withCookie("POST", { origin }), db);
    expect(out.status).toBe(204);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await getCurrentUser(db, withCookie("GET"))).toBeNull();
  });
});
