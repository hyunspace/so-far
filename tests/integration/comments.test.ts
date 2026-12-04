import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleDevLogin } from "@/server/auth/handlers";
import { handleListComments, handleListReplies } from "@/server/comments/handlers";
import * as schema from "@/server/db/schema";
import { createBook, createComment, createUser, db, noOf, pool, resetData, setupDatabase } from "./helpers";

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
const req = (query = "", cookie?: string) =>
  new Request(`${origin}/x${query}`, { headers: cookie ? { cookie } : {} });

async function setProgress(userId: string, contentId: string, editionId: string, percent: number, page: number | null = null) {
  await db.insert(schema.userContents).values({
    userId, contentId, editionId,
    progressType: page === null ? "PERCENT" : "PAGE",
    currentPage: page, currentPercent: percent,
  });
}

type Dto = {
  id: string; visibility: "VISIBLE" | "HIDDEN"; hiddenReason?: string; canReveal?: boolean;
  content?: string; edition?: { publisher: string | null; format: string }; percent: number;
  replyCount: number; likeCount: number; page: number | null;
} & Record<string, unknown>;
type Page = { comments: Dto[]; nextCursor: string | null; hasSavedProgress: boolean };

async function listAs(cookie: string, contentId: string, query = "") {
  const res = await handleListComments(req(query, cookie), db, await noOf(contentId));
  return { res, body: (await res.json()) as Page };
}

const HIDDEN_KEYS = ["content", "image", "images", "translation", "excerpt", "edition", "language", "storagePath"];
function expectNoBodyFields(dto: Dto) {
  for (const key of HIDDEN_KEYS) expect(dto, key).not.toHaveProperty(key);
}

describe("GET /contents/:id/comments", () => {
  it("requires login and an existing book", async () => {
    const { contentId } = await createBook();
    expect((await handleListComments(req(), db, await noOf(contentId))).status).toBe(401);
    const { cookie } = await login();
    expect((await handleListComments(req("", cookie), db, "999999")).status).toBe(404);
    expect((await handleListComments(req("", cookie), db, "nope")).status).toBe(404);
  });

  it("returns private, no-store responses", async () => {
    const { contentId } = await createBook();
    const { cookie } = await login();
    const { res } = await listAs(cookie, contentId);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("hides every body until the reader has saved a bookmark", async () => {
    const { contentId, editionId } = await createBook();
    const author = await createUser();
    await createComment({ contentId, editionId, userId: author.id, percent: 0, content: "secret-start" });
    const { cookie } = await login();
    const { body } = await listAs(cookie, contentId);
    expect(body.hasSavedProgress).toBe(false);
    expect(body.comments[0]).toMatchObject({ visibility: "HIDDEN", hiddenReason: "NO_PROGRESS", canReveal: false });
    expectNoBodyFields(body.comments[0]!);
    expect(JSON.stringify(body)).not.toContain("secret-start");
  });

  it("orders by percent, created time, id and gates by progress with page priority", async () => {
    const { contentId, editionId } = await createBook({ totalPages: 320 });
    const a = await createUser();
    const mk = (percent: number, page: number | null, content: string) =>
      createComment({ contentId, editionId, userId: a.id, percent, page, content });
    await mk(41, 131, "p41");
    await mk(40, 129, "p40-129");
    await mk(40, 128, "p40-128");
    await mk(10, 33, "p10");
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 40, 128);

    const { body } = await listAs(cookie, contentId);
    expect(body.hasSavedProgress).toBe(true);
    // Equal percents keep creation order; 129p is one page ahead of 128p.
    expect(body.comments.map((c) => [c.percent, c.page, c.visibility])).toEqual([
      [10, 33, "VISIBLE"],
      [40, 129, "HIDDEN"],
      [40, 128, "VISIBLE"],
      [41, 131, "HIDDEN"],
    ]);
    for (const dto of body.comments.filter((c) => c.visibility === "HIDDEN")) {
      expect(dto).toMatchObject({ hiddenReason: "PROGRESS", canReveal: true });
      expectNoBodyFields(dto);
    }
    const text = JSON.stringify(body);
    expect(text).not.toContain("p41");
    expect(text).not.toContain("p40-129");
    expect(text).toContain("p40-128");
  });

  it("includes the writing edition on readable comments only", async () => {
    const { contentId, editionId } = await createBook({ publisher: "민음사" });
    const [ebook] = await db
      .insert(schema.bookEditions)
      .values({ bookId: contentId, title: "e", language: "en", format: "EBOOK", totalPages: null })
      .returning();
    const a = await createUser();
    await createComment({ contentId, editionId, userId: a.id, percent: 10, page: 30 });
    await createComment({ contentId, editionId: ebook!.id, userId: a.id, percent: 20, page: null });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 15);
    const { body } = await listAs(cookie, contentId);
    expect(body.comments[0]).toMatchObject({ visibility: "VISIBLE", edition: { publisher: "민음사", format: "PAPER" } });
    expectNoBodyFields(body.comments[1]!);
  });

  it("applies operator hiding to the reader, even a completed one, without leaking the body", async () => {
    const { contentId, editionId } = await createBook();
    const a = await createUser();
    for (const moderationStatus of ["UNDER_REVIEW", "HIDDEN"] as const) {
      await createComment({ contentId, editionId, userId: a.id, percent: 5, content: `bad-${moderationStatus}`, moderationStatus });
    }
    await createComment({ contentId, editionId, userId: a.id, percent: 6, content: "flagged-ok", moderationStatus: "FLAGGED" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 100);
    await db.update(schema.userContents).set({ status: "COMPLETED", completedAt: new Date() }).where(eq(schema.userContents.userId, userId));

    const { body } = await listAs(cookie, contentId);
    expect(body.comments.map((c) => c.hiddenReason ?? c.visibility)).toEqual(["MODERATION", "MODERATION", "VISIBLE"]);
    const text = JSON.stringify(body);
    expect(text).not.toContain("bad-");
    expect(text).toContain("flagged-ok");
  });

  it("omits deleted comments and counts only live replies", async () => {
    const { contentId, editionId } = await createBook();
    const a = await createUser();
    const root = await createComment({ contentId, editionId, userId: a.id, percent: 5, content: "root" });
    await createComment({ contentId, editionId, userId: a.id, percent: 5, content: "gone", deletedAt: new Date() });
    await createComment({ contentId, editionId, userId: a.id, parentId: root.id, percent: 5, content: "r1" });
    await createComment({ contentId, editionId, userId: a.id, parentId: root.id, percent: 5, content: "r2", deletedAt: new Date() });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 50);
    const { body } = await listAs(cookie, contentId);
    expect(body.comments).toHaveLength(1);
    expect(body.comments[0]!.replyCount).toBe(1);
    expect(JSON.stringify(body)).not.toContain("gone");
  });

  it("pages with an opaque cursor without duplicates or gaps, including equal percents", async () => {
    const { contentId, editionId } = await createBook();
    const a = await createUser();
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) {
      ids.push((await createComment({ contentId, editionId, userId: a.id, percent: i < 4 ? 10 : 20 + i, content: `c${i}` })).id);
    }
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 100);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const { body } = await listAs(cookie, contentId, `?limit=3${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...body.comments.map((c) => c.id));
      cursor = body.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual(ids);
  });

  it("is not thrown off by a comment inserted mid-traversal", async () => {
    const { contentId, editionId } = await createBook();
    const a = await createUser();
    for (let i = 0; i < 4; i++) await createComment({ contentId, editionId, userId: a.id, percent: 10 + i });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 100);
    const first = await listAs(cookie, contentId, "?limit=2");
    await createComment({ contentId, editionId, userId: a.id, percent: 1 }); // lands before the cursor
    const second = await listAs(cookie, contentId, `?limit=2&cursor=${first.body.nextCursor}`);
    const all = [...first.body.comments, ...second.body.comments].map((c) => c.id);
    expect(new Set(all).size).toBe(all.length);
    expect(second.body.comments.map((c) => c.percent)).toEqual([12, 13]);
  });

  it("seeks with fromPercent to the nearest following comment and reports the end", async () => {
    const { contentId, editionId } = await createBook();
    const a = await createUser();
    for (const p of [10, 30, 60]) await createComment({ contentId, editionId, userId: a.id, percent: p });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 20);
    expect((await listAs(cookie, contentId, "?fromPercent=31")).body.comments.map((c) => c.percent)).toEqual([60]);
    expect((await listAs(cookie, contentId, "?fromPercent=61")).body).toMatchObject({ comments: [], nextCursor: null });
    // Seeking never saves progress.
    const [row] = await db.select().from(schema.userContents).where(eq(schema.userContents.userId, userId));
    expect(row!.currentPercent).toBe(20);
  });

  it("rejects bad queries and cursors from another thread", async () => {
    const one = await createBook();
    const two = await createBook();
    const a = await createUser();
    for (let i = 0; i < 3; i++) await createComment({ contentId: one.contentId, editionId: one.editionId, userId: a.id, percent: i });
    const { cookie } = await login();
    for (const q of ["?limit=0", "?limit=51", "?fromPercent=101", "?fromPercent=1.5", "?foo=1"]) {
      expect((await handleListComments(req(q, cookie), db, await noOf(one.contentId))).status, q).toBe(400);
    }
    const { body } = await listAs(cookie, one.contentId, "?limit=1");
    const cursor = body.nextCursor!;
    expect((await handleListComments(req(`?cursor=${cursor}&fromPercent=3`, cookie), db, await noOf(one.contentId))).status).toBe(400);
    expect((await handleListComments(req(`?cursor=${cursor}`, cookie), db, await noOf(two.contentId))).status).toBe(400);
    expect((await handleListComments(req("?cursor=garbage", cookie), db, await noOf(one.contentId))).status).toBe(400);
  });

  it("never shows one reader's gate to another", async () => {
    const { contentId, editionId } = await createBook();
    const a = await createUser();
    await createComment({ contentId, editionId, userId: a.id, percent: 50, content: "midbook" });
    const early = await login("early");
    const late = await login("late");
    await setProgress(early.userId, contentId, editionId, 10);
    await setProgress(late.userId, contentId, editionId, 60);
    expect((await listAs(early.cookie, contentId)).body.comments[0]!.visibility).toBe("HIDDEN");
    expect((await listAs(late.cookie, contentId)).body.comments[0]!.visibility).toBe("VISIBLE");
  });
});

describe("GET /comments/:id/replies", () => {
  async function thread() {
    const { contentId, editionId } = await createBook();
    const a = await createUser();
    const parent = await createComment({ contentId, editionId, userId: a.id, percent: 30, content: "parent-body" });
    return { contentId, editionId, a, parent };
  }
  const replies = async (cookie: string, id: string, query = "") => {
    const res = await handleListReplies(req(query, cookie), db, id);
    return { res, body: (await res.json()) as Page };
  };

  it("requires login and a live root parent", async () => {
    const { parent, a, contentId, editionId } = await thread();
    expect((await handleListReplies(req(), db, parent.id)).status).toBe(401);
    const { cookie } = await login();
    expect((await handleListReplies(req("", cookie), db, crypto.randomUUID())).status).toBe(404);
    const reply = await createComment({ contentId, editionId, userId: a.id, parentId: parent.id, percent: 31 });
    expect((await handleListReplies(req("", cookie), db, reply.id)).status).toBe(404); // depth is one
    const dead = await createComment({ contentId, editionId, userId: a.id, percent: 32, deletedAt: new Date() });
    expect((await handleListReplies(req("", cookie), db, dead.id)).status).toBe(404);
  });

  it("evaluates each reply on its own when the parent is readable", async () => {
    const { parent, a, contentId, editionId } = await thread();
    await createComment({ contentId, editionId, userId: a.id, parentId: parent.id, percent: 31, content: "safe-reply" });
    await createComment({ contentId, editionId, userId: a.id, parentId: parent.id, percent: 80, content: "spoiler-reply" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 40);
    const { body } = await replies(cookie, parent.id);
    expect(body.comments.map((c) => c.visibility)).toEqual(["VISIBLE", "HIDDEN"]);
    expect(body.comments[1]).toMatchObject({ hiddenReason: "PROGRESS" });
    expect(JSON.stringify(body)).not.toContain("spoiler-reply");
  });

  it("starts replies hidden while the parent is hidden by progress, but each can be opened on its own", async () => {
    const { parent, a, contentId, editionId } = await thread();
    await createComment({ contentId, editionId, userId: a.id, parentId: parent.id, percent: 31, content: "early-reply" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 10);
    const { body } = await replies(cookie, parent.id);
    expect(body.comments[0]).toMatchObject({ visibility: "HIDDEN", hiddenReason: "PARENT", canReveal: true });
    expectNoBodyFields(body.comments[0]!);
    expect(JSON.stringify(body)).not.toContain("early-reply");
  });

  it("keeps replies of an operator-hidden parent reachable, hidden by default", async () => {
    const { a, contentId, editionId } = await thread();
    const parent = await createComment({ contentId, editionId, userId: a.id, percent: 5, content: "mod-parent", moderationStatus: "HIDDEN" });
    await createComment({ contentId, editionId, userId: a.id, parentId: parent.id, percent: 6, content: "ok-reply" });
    await createComment({ contentId, editionId, userId: a.id, parentId: parent.id, percent: 7, content: "bad-reply", moderationStatus: "UNDER_REVIEW" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 50);
    const { body } = await replies(cookie, parent.id);
    expect(body.comments.map((c) => c.hiddenReason)).toEqual(["PARENT", "MODERATION"]);
    const text = JSON.stringify(body);
    expect(text).not.toContain("ok-reply");
    expect(text).not.toContain("bad-reply");
    // The parent itself stays a moderation card in the root list.
    expect((await listAs(cookie, contentId)).body.comments[0]).toMatchObject({ hiddenReason: "MODERATION" });
  });

  it("pages replies oldest first and rejects a cursor from another parent", async () => {
    const { parent, a, contentId, editionId } = await thread();
    const other = await createComment({ contentId, editionId, userId: a.id, percent: 40 });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await createComment({ contentId, editionId, userId: a.id, parentId: parent.id, percent: 31 })).id);
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 100);
    const first = await replies(cookie, parent.id, "?limit=2");
    const second = await replies(cookie, parent.id, `?limit=2&cursor=${first.body.nextCursor}`);
    const third = await replies(cookie, parent.id, `?limit=2&cursor=${second.body.nextCursor}`);
    expect([...first.body.comments, ...second.body.comments, ...third.body.comments].map((c) => c.id)).toEqual(ids);
    expect(third.body.nextCursor).toBeNull();
    expect((await handleListReplies(req(`?cursor=${first.body.nextCursor}`, cookie), db, other.id)).status).toBe(400);
  });
});
