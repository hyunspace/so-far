import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleDevLogin } from "@/server/auth/handlers";
import * as schema from "@/server/db/schema";
import {
  handleGetProgress,
  handleListMyContents,
  handleSaveProgress,
} from "@/server/progress/handlers";
import { createRateLimiter } from "@/server/rate-limit";
import { createBook, createComment, db, noOf, pool, resetData, setupDatabase } from "./helpers";

beforeAll(setupDatabase);
beforeEach(() => {
  vi.stubEnv("APP_ENV", "development");
  return resetData();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

const origin = "http://localhost:3000";
async function login(nickname = "alice") {
  const res = await handleDevLogin(
    new Request(`${origin}/api/v1/dev/login`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ nickname }),
    }),
    db,
  );
  const { user } = (await res.json()) as { user: { id: string } };
  return { cookie: res.headers.get("set-cookie")!.split(";")[0]!, userId: user.id };
}

const get = (cookie?: string) =>
  new Request(`${origin}/x`, { headers: cookie ? { cookie } : {} });
const put = (body: unknown, cookie?: string, headers: Record<string, string> = { origin }) =>
  new Request(`${origin}/x`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

type Progress = {
  progress: {
    editionId: string; progressType: string; currentPage: number | null; currentPercent: number;
    status: string; completedAt: string | null; startedAt: string;
  } | null;
  editionChanged?: boolean;
};
const save = async (contentId: string, body: unknown, cookie: string) =>
  handleSaveProgress(put(body, cookie), db, await noOf(contentId));
const read = async (contentId: string, cookie: string) =>
  (await (await handleGetProgress(get(cookie), db, await noOf(contentId))).json()) as Progress;
const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;

async function paperBook() {
  return createBook({ format: "PAPER", totalPages: 320 });
}
async function ebookIn(contentId: string) {
  const [e] = await db
    .insert(schema.bookEditions)
    .values({ bookId: contentId, title: "e", language: "en", format: "EBOOK", totalPages: null })
    .returning();
  return e!.id;
}

describe("GET /contents/:id/progress", () => {
  it("requires login and a real work", async () => {
    const { contentId } = await paperBook();
    const { cookie } = await login();
    expect((await handleGetProgress(get(), db, await noOf(contentId))).status).toBe(401);
    expect((await handleGetProgress(get(cookie), db, "999999")).status).toBe(404);
    expect((await handleGetProgress(get(cookie), db, "not-a-number")).status).toBe(404);
  });

  it("returns null before anything is saved and the saved value after", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie } = await login();
    const res = await handleGetProgress(get(cookie), db, await noOf(contentId));
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(((await res.json()) as Progress).progress).toBeNull();

    await save(contentId, { editionId, progressType: "PAGE", page: 128 }, cookie);
    expect((await read(contentId, cookie)).progress).toMatchObject({ currentPage: 128, currentPercent: 40 });
  });
});

describe("PUT /contents/:id/progress", () => {
  it("saves page progress and derives the percent on the server", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie } = await login();
    const res = await save(contentId, { editionId, progressType: "PAGE", page: 128 }, cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Progress;
    expect(body.progress).toMatchObject({
      editionId, progressType: "PAGE", currentPage: 128, currentPercent: 40, status: "READING", completedAt: null,
    });
    expect(body.editionChanged).toBe(false);
  });

  it("saves percent progress for an edition without page count", async () => {
    const { contentId } = await paperBook();
    const ebook = await ebookIn(contentId);
    const { cookie } = await login();
    const res = await save(contentId, { editionId: ebook, progressType: "PERCENT", percent: 70 }, cookie);
    expect(((await res.json()) as Progress).progress).toMatchObject({ progressType: "PERCENT", currentPage: null, currentPercent: 70 });
  });

  it("accepts the 0 and last-page / 100 boundaries without auto-completing", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie } = await login();
    expect(((await (await save(contentId, { editionId, progressType: "PAGE", page: 0 }, cookie)).json()) as Progress).progress).toMatchObject({ currentPercent: 0 });
    const last = ((await (await save(contentId, { editionId, progressType: "PAGE", page: 320 }, cookie)).json()) as Progress).progress;
    expect(last).toMatchObject({ currentPercent: 100, status: "READING" });
    const pct = ((await (await save(contentId, { editionId, progressType: "PERCENT", percent: 100 }, cookie)).json()) as Progress).progress;
    expect(pct).toMatchObject({ currentPercent: 100, status: "READING" });
  });

  it("refuses page mode without a page count and percent/page out of range", async () => {
    const { contentId, editionId } = await paperBook();
    const ebook = await ebookIn(contentId);
    const { cookie } = await login();
    const bad: [unknown, string][] = [
      [{ editionId: ebook, progressType: "PAGE", page: 10 }, "PROGRESS_PAGE_MODE_UNAVAILABLE"],
      [{ editionId, progressType: "PAGE", page: 321 }, "PROGRESS_INVALID_PAGE"],
      [{ editionId, progressType: "PAGE", page: -1 }, "PROGRESS_INVALID_PAGE"],
      [{ editionId, progressType: "PAGE", page: 1.5 }, "PROGRESS_INVALID_PAGE"],
      [{ editionId, progressType: "PERCENT", percent: 101 }, "PROGRESS_INVALID_PERCENT"],
      [{ editionId, progressType: "PERCENT", percent: -1 }, "PROGRESS_INVALID_PERCENT"],
      [{ editionId, progressType: "PERCENT", percent: 40.5 }, "PROGRESS_INVALID_PERCENT"],
    ];
    for (const [body, expected] of bad) {
      const res = await save(contentId, body, cookie);
      expect(res.status).toBe(400);
      expect(await code(res)).toBe(expected);
    }
    expect((await read(contentId, cookie)).progress).toBeNull();
  });

  it("keeps the previous progress when a later save fails", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie } = await login();
    await save(contentId, { editionId, progressType: "PAGE", page: 160 }, cookie);
    expect((await save(contentId, { editionId, progressType: "PAGE", page: 999 }, cookie)).status).toBe(400);
    expect((await read(contentId, cookie)).progress).toMatchObject({ currentPage: 160, currentPercent: 50 });
  });

  it("rejects a client percent in page mode and any field the owner does not control", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie, userId } = await login();
    const bad = [
      { editionId, progressType: "PAGE", page: 10, percent: 99 },
      { editionId, progressType: "PERCENT", percent: 10, page: 5 },
      { editionId, progressType: "PERCENT", percent: 10, status: "COMPLETED" },
      { editionId, progressType: "PERCENT", percent: 10, userId },
      { editionId, progressType: "PERCENT", percent: 10, completedAt: "2020-01-01T00:00:00Z" },
      { editionId, progressType: "PERCENT" },
      { editionId, percent: 10 },
      { progressType: "PERCENT", percent: 10 },
      "not json",
    ];
    for (const body of bad) expect((await save(contentId, body, cookie)).status).toBe(400);
    expect((await read(contentId, cookie)).progress).toBeNull();
  });

  it("allows lowering progress without touching existing comments", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie, userId } = await login();
    await save(contentId, { editionId, progressType: "PAGE", page: 200 }, cookie);
    const comment = await createComment({ contentId, editionId, userId, page: 200, percent: 62, content: "later" });
    await save(contentId, { editionId, progressType: "PAGE", page: 10 }, cookie);
    expect((await read(contentId, cookie)).progress).toMatchObject({ currentPage: 10, currentPercent: 3 });
    const [row] = await db.select().from(schema.comments).where(eq(schema.comments.id, comment.id));
    expect(row).toMatchObject({ page: 200, percent: 62, editionId });
  });

  it("completes at 100%, keeps the completion time, and cancelling needs a lower explicit progress", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie } = await login();
    const done = ((await (await save(contentId, { editionId, completed: true }, cookie)).json()) as Progress).progress!;
    expect(done).toMatchObject({ status: "COMPLETED", currentPage: 320, currentPercent: 100, progressType: "PAGE" });
    expect(done.completedAt).not.toBeNull();

    await new Promise((r) => setTimeout(r, 15));
    const again = ((await (await save(contentId, { editionId, completed: true }, cookie)).json()) as Progress).progress!;
    expect(again.completedAt).toBe(done.completedAt);

    const cancelled = ((await (await save(contentId, { editionId, progressType: "PAGE", page: 100 }, cookie)).json()) as Progress).progress!;
    expect(cancelled).toMatchObject({ status: "READING", completedAt: null, currentPage: 100, currentPercent: 31 });
  });

  it("completes an ebook at 100 percent", async () => {
    const { contentId } = await paperBook();
    const ebook = await ebookIn(contentId);
    const { cookie } = await login();
    const res = await save(contentId, { editionId: ebook, completed: true }, cookie);
    expect(((await res.json()) as Progress).progress).toMatchObject({ status: "COMPLETED", progressType: "PERCENT", currentPage: null, currentPercent: 100 });
  });

  it("switches edition only with an explicit position and never converts pages", async () => {
    const { contentId, editionId } = await paperBook();
    const ebook = await ebookIn(contentId);
    const { cookie } = await login();
    await save(contentId, { editionId, progressType: "PAGE", page: 160 }, cookie);

    const switched = (await (await save(contentId, { editionId: ebook, progressType: "PERCENT", percent: 5 }, cookie)).json()) as Progress;
    expect(switched.editionChanged).toBe(true);
    expect(switched.progress).toMatchObject({ editionId: ebook, currentPage: null, currentPercent: 5 });
    expect(await db.select().from(schema.userContents)).toHaveLength(1);
  });

  it("keeps old comments on their original edition after the author switches edition", async () => {
    const { contentId, editionId } = await paperBook();
    const ebook = await ebookIn(contentId);
    const { cookie, userId } = await login();
    await save(contentId, { editionId, progressType: "PAGE", page: 160 }, cookie);
    const comment = await createComment({ contentId, editionId, userId, page: 160, percent: 50 });
    await save(contentId, { editionId: ebook, progressType: "PERCENT", percent: 5 }, cookie);
    const [row] = await db.select().from(schema.comments).where(eq(schema.comments.id, comment.id));
    expect(row).toMatchObject({ editionId, page: 160, percent: 50 });
  });

  it("rejects an edition of another work, an unknown edition and an unknown work", async () => {
    const a = await paperBook();
    const b = await paperBook();
    const { cookie } = await login();
    const foreign = await save(a.contentId, { editionId: b.editionId, progressType: "PERCENT", percent: 1 }, cookie);
    expect(foreign.status).toBe(404);
    expect(await code(foreign)).toBe("EDITION_NOT_FOUND");
    const ghost = "00000000-0000-4000-8000-00000000dead";
    expect(await code(await save(a.contentId, { editionId: ghost, progressType: "PERCENT", percent: 1 }, cookie))).toBe("EDITION_NOT_FOUND");
    expect(
      (await handleSaveProgress(put({ editionId: a.editionId, progressType: "PERCENT", percent: 1 }, cookie), db, "999999")).status,
    ).toBe(404);
    expect(await db.select().from(schema.userContents)).toHaveLength(0);
  });

  it("keeps each user's progress separate", async () => {
    const { contentId, editionId } = await paperBook();
    const alice = await login("alice");
    const bob = await login("bob");
    await save(contentId, { editionId, progressType: "PERCENT", percent: 30 }, alice.cookie);
    expect((await read(contentId, bob.cookie)).progress).toBeNull();
    await save(contentId, { editionId, progressType: "PERCENT", percent: 80 }, bob.cookie);
    expect((await read(contentId, alice.cookie)).progress).toMatchObject({ currentPercent: 30 });
  });

  it("requires login, a same-origin request, and an active account", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie, userId } = await login();
    const body = { editionId, progressType: "PERCENT", percent: 10 };
    expect((await handleSaveProgress(put(body), db, contentId)).status).toBe(401);
    expect((await handleSaveProgress(put(body, cookie, { origin: "https://evil.example" }), db, contentId)).status).toBe(403);
    expect((await handleSaveProgress(put(body, cookie, {}), db, contentId)).status).toBe(403);
    await db.update(schema.users).set({ status: "SUSPENDED" }).where(eq(schema.users.id, userId));
    expect((await handleSaveProgress(put(body, cookie), db, contentId)).status).toBe(401);
    expect(await db.select().from(schema.userContents)).toHaveLength(0);
  });

  it("handles concurrent first saves without errors or duplicates", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie } = await login();
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => save(contentId, { editionId, progressType: "PERCENT", percent: i * 10 }, cookie)),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const rows = await db.select().from(schema.userContents);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.currentPercent % 10).toBe(0);
  });

  it("limits saves per user", async () => {
    const { contentId, editionId } = await paperBook();
    const { cookie } = await login();
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    const body = { editionId, progressType: "PERCENT", percent: 1 };
    expect((await handleSaveProgress(put(body, cookie), db, await noOf(contentId), limiter)).status).toBe(200);
    expect((await handleSaveProgress(put(body, cookie), db, await noOf(contentId), limiter)).status).toBe(429);
  });
});

describe("GET /me/contents", () => {
  it("requires login and starts empty", async () => {
    expect((await handleListMyContents(get(), db)).status).toBe(401);
    const { cookie } = await login();
    expect(((await (await handleListMyContents(get(cookie), db)).json()) as { contents: unknown[] }).contents).toEqual([]);
  });

  it("lists only my works, most recently updated first, with work, edition and progress", async () => {
    const first = await paperBook();
    const second = await paperBook();
    const other = await paperBook();
    const alice = await login("alice");
    const bob = await login("bob");
    await save(first.contentId, { editionId: first.editionId, progressType: "PAGE", page: 32 }, alice.cookie);
    await new Promise((r) => setTimeout(r, 15));
    await save(second.contentId, { editionId: second.editionId, progressType: "PERCENT", percent: 55 }, alice.cookie);
    await save(other.contentId, { editionId: other.editionId, progressType: "PERCENT", percent: 9 }, bob.cookie);

    const res = await handleListMyContents(get(alice.cookie), db);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const { contents } = (await res.json()) as {
      contents: { content: { id: string; author: string }; edition: { totalPages: number | null; format: string }; progress: { currentPercent: number } }[];
    };
    expect(contents.map((c) => c.content.id)).toEqual([second.contentId, first.contentId]);
    expect(contents[1]).toMatchObject({ edition: { totalPages: 320, format: "PAPER" }, progress: { currentPercent: 10 } });
    expect(JSON.stringify(contents)).not.toContain(other.contentId);
  });

  it("shows the edition the user is currently reading", async () => {
    const { contentId, editionId } = await paperBook();
    const ebook = await ebookIn(contentId);
    const { cookie } = await login();
    await save(contentId, { editionId, progressType: "PAGE", page: 10 }, cookie);
    await save(contentId, { editionId: ebook, progressType: "PERCENT", percent: 4 }, cookie);
    const { contents } = (await (await handleListMyContents(get(cookie), db)).json()) as { contents: { edition: { id: string; format: string } }[] };
    expect(contents).toHaveLength(1);
    expect(contents[0]!.edition).toMatchObject({ id: ebook, format: "EBOOK" });
  });
});
