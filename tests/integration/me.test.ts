import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleDevLogin } from "@/server/auth/handlers";
import { handleGetMe, handlePatchMe } from "@/server/me/handlers";
import * as schema from "@/server/db/schema";
import { db, pool, resetData, setupDatabase } from "./helpers";

beforeAll(setupDatabase);
beforeEach(() => {
  vi.stubEnv("APP_ENV", "development");
  return resetData();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

const origin = "http://localhost:3000";
const url = `${origin}/api/v1/me`;

async function loginAs(nickname: string, preferredLanguage: "ko" | "en" = "ko") {
  const res = await handleDevLogin(
    new Request(`${origin}/api/v1/dev/login`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ nickname, preferredLanguage }),
    }),
    db,
  );
  const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  const { user } = (await res.json()) as { user: { id: string } };
  return { cookie, id: user.id };
}

const get = (cookie?: string) =>
  new Request(url, { headers: cookie ? { cookie } : {} });
const patch = (body: unknown, cookie?: string, headers: Record<string, string> = { origin }) =>
  new Request(url, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("GET /me", () => {
  it("returns the signed-in user's profile without caching", async () => {
    const { cookie, id } = await loginAs("alice", "en");
    const res = await handleGetMe(get(cookie), db);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      user: { id, nickname: "alice", preferredLanguage: "en", profileImageUrl: null },
    });
  });

  it("requires authentication, with a stable error shape", async () => {
    for (const cookie of [undefined, "sf_session=forged"]) {
      const res = await handleGetMe(get(cookie), db);
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(await res.json()).toEqual({
        error: { code: "AUTH_REQUIRED", message: "Authentication required" },
      });
    }
  });

  it("does not expose internal status fields", async () => {
    const { cookie } = await loginAs("alice");
    const body = (await (await handleGetMe(get(cookie), db)).json()) as { user: object };
    expect(Object.keys(body.user).sort()).toEqual(
      ["id", "nickname", "preferredLanguage", "profileImageUrl"].sort(),
    );
  });
});

describe("PATCH /me", () => {
  it("updates the nickname and language and syncs the UI language cookie", async () => {
    const { cookie, id } = await loginAs("alice");
    const res = await handlePatchMe(
      patch({ nickname: "  앨리스 ", preferredLanguage: "en" }, cookie),
      db,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { nickname: "앨리스", preferredLanguage: "en" } });
    expect(res.headers.get("set-cookie")).toContain("NEXT_LOCALE=en");

    const [row] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    expect(row).toMatchObject({ nickname: "앨리스", preferredLanguage: "en" });
  });

  it("does not touch the language cookie when only the nickname changes", async () => {
    const { cookie } = await loginAs("alice");
    const res = await handlePatchMe(patch({ nickname: "new" }, cookie), db);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("bumps updated_at", async () => {
    const { cookie, id } = await loginAs("alice");
    const [before] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    await new Promise((r) => setTimeout(r, 20));
    await handlePatchMe(patch({ nickname: "changed" }, cookie), db);
    const [after] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    expect(after!.updatedAt.getTime()).toBeGreaterThan(before!.updatedAt.getTime());
  });

  it("rejects invalid input with VALIDATION_FAILED and names only the fields", async () => {
    const { cookie } = await loginAs("alice");
    const cases: unknown[] = [{}, { nickname: "" }, { nickname: "x".repeat(51) }, { preferredLanguage: "fr" }, "not json"];
    for (const body of cases) {
      const res = await handlePatchMe(patch(body, cookie), db);
      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: { code: string; fields: string[] } };
      expect(json.error.code).toBe("VALIDATION_FAILED");
      expect(JSON.stringify(json)).not.toContain("x".repeat(51));
    }
    const named = await handlePatchMe(patch({ preferredLanguage: "fr" }, cookie), db);
    expect(((await named.json()) as { error: { fields: string[] } }).error.fields).toEqual(["preferredLanguage"]);
  });

  it("cannot change id, status or any field the owner does not control", async () => {
    const { cookie, id } = await loginAs("alice");
    const other = await loginAs("bob");
    for (const extra of [{ id: other.id }, { status: "SUSPENDED" }, { userId: other.id }]) {
      expect((await handlePatchMe(patch({ nickname: "hacker", ...extra }, cookie), db)).status).toBe(400);
    }
    const [alice] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    const [bob] = await db.select().from(schema.users).where(eq(schema.users.id, other.id));
    expect(alice).toMatchObject({ nickname: "alice", status: "ACTIVE" });
    expect(bob).toMatchObject({ nickname: "bob", status: "ACTIVE" });
  });

  it("only ever updates the session's own user", async () => {
    const alice = await loginAs("alice");
    const bob = await loginAs("bob");
    await handlePatchMe(patch({ nickname: "alice2" }, alice.cookie), db);
    const [b] = await db.select().from(schema.users).where(eq(schema.users.id, bob.id));
    expect(b!.nickname).toBe("bob");
  });

  it("requires authentication and a same-origin request", async () => {
    const { cookie } = await loginAs("alice");
    expect((await handlePatchMe(patch({ nickname: "x" }), db)).status).toBe(401);
    expect((await handlePatchMe(patch({ nickname: "x" }, cookie, { origin: "https://evil.example" }), db)).status).toBe(403);
    expect((await handlePatchMe(patch({ nickname: "x" }, cookie, {}), db)).status).toBe(403);
    const [row] = await db.select().from(schema.users);
    expect(row!.nickname).toBe("alice");
  });

  it("rejects suspended accounts even with a live session", async () => {
    const { cookie, id } = await loginAs("alice");
    await db.update(schema.users).set({ status: "SUSPENDED" }).where(eq(schema.users.id, id));
    expect((await handlePatchMe(patch({ nickname: "x" }, cookie), db)).status).toBe(401);
  });
});
