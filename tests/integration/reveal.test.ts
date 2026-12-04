import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleDevLogin } from "@/server/auth/handlers";
import { handleListComments, handleListReplies, handleRevealComment } from "@/server/comments/handlers";
import * as schema from "@/server/db/schema";
import { createRateLimiter } from "@/server/rate-limit";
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
const post = (cookie?: string, headers: Record<string, string> = { origin }) =>
  new Request(`${origin}/x`, { method: "POST", headers: { ...(cookie ? { cookie } : {}), ...headers } });
const get = (cookie: string, query = "") => new Request(`${origin}/x${query}`, { headers: { cookie } });

async function setProgress(userId: string, contentId: string, editionId: string, percent: number) {
  await db.insert(schema.userContents).values({
    userId, contentId, editionId, progressType: "PERCENT", currentPage: null, currentPercent: percent,
  });
}

type Revealed = {
  status: "REVEALED" | "MODERATED"; id?: string;
  comment?: { id: string; visibility: string; content: string; edition: { publisher: string | null; format: string } };
};
async function reveal(cookie: string, id: string) {
  const res = await handleRevealComment(post(cookie), db, id);
  return { res, body: (await res.json()) as Revealed & { error?: { code: string } } };
}

async function setup() {
  const { contentId, editionId } = await createBook({ publisher: "민음사" });
  const author = await createUser();
  return { contentId, editionId, author };
}

describe("POST /comments/:id/reveal", () => {
  it("rejects cross-origin and anonymous requests", async () => {
    const { contentId, editionId, author } = await setup();
    const c = await createComment({ contentId, editionId, userId: author.id, percent: 80 });
    const { cookie } = await login();
    expect((await handleRevealComment(post(cookie, {}), db, c.id)).status).toBe(403);
    expect((await handleRevealComment(post(cookie, { origin: "https://evil.example" }), db, c.id)).status).toBe(403);
    expect((await handleRevealComment(post(undefined), db, c.id)).status).toBe(401);
  });

  it("opens a comment that is ahead of the reader, with body and writing edition", async () => {
    const { contentId, editionId, author } = await setup();
    const c = await createComment({ contentId, editionId, userId: author.id, percent: 80, content: "later-scene" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 10);

    const { res, body } = await reveal(cookie, c.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(body.status).toBe("REVEALED");
    expect(body.comment).toMatchObject({
      id: c.id, visibility: "VISIBLE", content: "later-scene", edition: { publisher: "민음사", format: "PAPER" },
    });
  });

  it("stores nothing: the list stays hidden and a repeat request answers the same", async () => {
    const { contentId, editionId, author } = await setup();
    const c = await createComment({ contentId, editionId, userId: author.id, percent: 80, content: "later-scene" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 10);

    const first = await reveal(cookie, c.id);
    const again = await reveal(cookie, c.id);
    expect(again.body).toEqual(first.body);

    const list = await handleListComments(get(cookie), db, await noOf(contentId));
    const text = JSON.stringify(await list.json());
    expect(text).toContain('"hiddenReason":"PROGRESS"');
    expect(text).not.toContain("later-scene");
  });

  it("needs a saved bookmark and never answers for someone else's gate", async () => {
    const { contentId, editionId, author } = await setup();
    const c = await createComment({ contentId, editionId, userId: author.id, percent: 0, content: "first-line" });
    const { cookie } = await login();
    const { res, body } = await reveal(cookie, c.id);
    expect(res.status).toBe(403);
    expect(body.error?.code).toBe("PROGRESS_REQUIRED");
    expect(JSON.stringify(body)).not.toContain("first-line");
  });

  it("answers with the status alone for operator-hidden comments, even for a finished reader", async () => {
    const { contentId, editionId, author } = await setup();
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 100);
    await db.update(schema.userContents).set({ status: "COMPLETED", completedAt: new Date() }).where(eq(schema.userContents.userId, userId));

    for (const moderationStatus of ["UNDER_REVIEW", "HIDDEN"] as const) {
      const c = await createComment({ contentId, editionId, userId: author.id, percent: 5, content: `secret-${moderationStatus}`, moderationStatus });
      const { res, body } = await reveal(cookie, c.id);
      expect(res.status).toBe(200);
      expect(body).toEqual({ status: "MODERATED", id: c.id });
      expect(JSON.stringify(body)).not.toContain("secret-");
    }
    // A report alone does not hide the comment.
    const flagged = await createComment({ contentId, editionId, userId: author.id, percent: 6, content: "still-readable", moderationStatus: "FLAGGED" });
    expect((await reveal(cookie, flagged.id)).body.status).toBe("REVEALED");
  });

  it("answers an operator-hidden comment without any bookmark too, never with a body", async () => {
    const { contentId, editionId, author } = await setup();
    const c = await createComment({ contentId, editionId, userId: author.id, percent: 5, content: "secret", moderationStatus: "HIDDEN" });
    const { cookie } = await login();
    const { body } = await reveal(cookie, c.id);
    expect(body).toEqual({ status: "MODERATED", id: c.id });
  });

  it("reflects a moderation change on the very next request", async () => {
    const { contentId, editionId, author } = await setup();
    const c = await createComment({ contentId, editionId, userId: author.id, percent: 80, content: "body-text" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 10);
    expect((await reveal(cookie, c.id)).body.status).toBe("REVEALED");
    await db.update(schema.comments).set({ moderationStatus: "UNDER_REVIEW" }).where(eq(schema.comments.id, c.id));
    expect(await reveal(cookie, c.id).then((r) => r.body)).toEqual({ status: "MODERATED", id: c.id });
  });

  it("treats deleted and unknown comments as not found", async () => {
    const { contentId, editionId, author } = await setup();
    const dead = await createComment({ contentId, editionId, userId: author.id, percent: 5, content: "gone", deletedAt: new Date() });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 50);
    for (const id of [dead.id, crypto.randomUUID(), "not-a-uuid"]) {
      expect((await handleRevealComment(post(cookie), db, id)).status, id).toBe(404);
    }
  });

  it("judges a reply on its own: it opens under an operator-hidden or spoiler parent", async () => {
    const { contentId, editionId, author } = await setup();
    const parent = await createComment({ contentId, editionId, userId: author.id, percent: 60, content: "parent", moderationStatus: "HIDDEN" });
    const reply = await createComment({ contentId, editionId, userId: author.id, parentId: parent.id, percent: 61, content: "the-reply" });
    const badReply = await createComment({ contentId, editionId, userId: author.id, parentId: parent.id, percent: 62, content: "bad-reply", moderationStatus: "UNDER_REVIEW" });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 10);

    expect((await reveal(cookie, reply.id)).body.comment).toMatchObject({ content: "the-reply" });
    expect((await reveal(cookie, badReply.id)).body).toEqual({ status: "MODERATED", id: badReply.id });
    expect((await reveal(cookie, parent.id)).body).toEqual({ status: "MODERATED", id: parent.id });

    // The replies list keeps them hidden until the reader opens each one.
    const list = await handleListReplies(get(cookie), db, parent.id);
    const text = JSON.stringify(await list.json());
    expect(text).not.toContain("the-reply");
    expect(text).not.toContain("bad-reply");
  });

  it("limits requests per user", async () => {
    const { contentId, editionId, author } = await setup();
    const c = await createComment({ contentId, editionId, userId: author.id, percent: 5 });
    const { cookie, userId } = await login();
    await setProgress(userId, contentId, editionId, 50);
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect((await handleRevealComment(post(cookie), db, c.id, limiter)).status).toBe(200);
    expect((await handleRevealComment(post(cookie), db, c.id, limiter)).status).toBe(200);
    const blocked = await handleRevealComment(post(cookie), db, c.id, limiter);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
});
