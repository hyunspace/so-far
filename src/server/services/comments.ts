import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { ReaderProgress } from "@/lib/progress";
import { evaluateVisibility, isModerated, type ModerationStatus, type Visibility } from "@/lib/visibility";
import type { Database } from "../db/client";
import { bookEditions, commentLikes, comments, users } from "../db/schema";
import { getProgress } from "./progress";

// Opaque keyset cursor. It is bound to the content (or parent) it was issued
// for so a token cannot be replayed against another thread.
interface Cursor {
  scope: string;
  percent: number;
  createdAt: string; // microsecond-precision UTC text straight from PostgreSQL
  id: string;
}

export const encodeCursor = (cursor: Cursor) =>
  Buffer.from(JSON.stringify(cursor)).toString("base64url");

export function decodeCursor(token: string, scope: string): Cursor | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    if (typeof value !== "object" || value === null) return null;
    const c = value as Record<string, unknown>;
    if (
      c.scope !== scope ||
      typeof c.percent !== "number" ||
      !Number.isInteger(c.percent) ||
      typeof c.createdAt !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(c.createdAt) ||
      typeof c.id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(c.id)
    ) {
      return null;
    }
    return c as unknown as Cursor;
  } catch {
    return null;
  }
}

const createdAtText = sql<string>`to_char(${comments.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const likeCount = sql<number>`(select count(*)::int from ${commentLikes} where ${commentLikes.commentId} = ${comments.id})`;
const replyCount = sql<number>`(select count(*)::int from ${comments} r where r.parent_id = ${comments.id} and r.deleted_at is null)`;

const rowSelection = {
  id: comments.id,
  contentId: comments.contentId,
  parentId: comments.parentId,
  editionId: comments.editionId,
  page: comments.page,
  percent: comments.percent,
  content: comments.content,
  language: comments.language,
  moderationStatus: comments.moderationStatus,
  createdAt: comments.createdAt,
  createdAtText,
  likeCount,
  replyCount,
  authorNickname: users.nickname,
  editionPublisher: bookEditions.publisher,
  editionLanguage: bookEditions.language,
  editionFormat: bookEditions.format,
};
export type CommentDto =
  | {
      id: string;
      parentId: string | null;
      percent: number;
      page: number | null;
      author: { nickname: string };
      createdAt: string;
      visibility: "VISIBLE";
      likeCount: number;
      replyCount: number;
      content: string | null;
      language: string | null;
      edition: { id: string; publisher: string | null; language: string; format: string };
    }
  | {
      id: string;
      parentId: string | null;
      percent: number;
      page: number | null;
      author: { nickname: string };
      createdAt: string;
      visibility: "HIDDEN";
      hiddenReason: "NO_PROGRESS" | "MODERATION" | "PARENT" | "PROGRESS";
      canReveal: boolean;
      likeCount: number;
      replyCount: number;
    };

// The only place a comment becomes an API object. A hidden comment gets a
// separate, whitelisted shape: no body, image, translation, preview or
// edition object can leak from a spread of the database row.
export function toCommentDto(row: Row, visibility: Visibility): CommentDto {
  const base = {
    id: row.id,
    parentId: row.parentId,
    percent: row.percent,
    page: row.page,
    author: { nickname: row.authorNickname },
    createdAt: row.createdAt.toISOString(),
    likeCount: row.likeCount,
    replyCount: row.replyCount,
  };
  if (visibility.kind === "VISIBLE") {
    return {
      ...base,
      visibility: "VISIBLE",
      content: row.content,
      language: row.language,
      edition: {
        id: row.editionId,
        publisher: row.editionPublisher,
        language: row.editionLanguage,
        format: row.editionFormat,
      },
    };
  }
  return {
    ...base,
    visibility: "HIDDEN",
    hiddenReason: visibility.reason,
    canReveal: visibility.canReveal,
  };
}

function toReader(progress: Awaited<ReturnType<typeof getProgress>>): ReaderProgress | null {
  return progress
    ? {
        editionId: progress.editionId,
        status: progress.status as ReaderProgress["status"],
        currentPage: progress.currentPage,
        currentPercent: progress.currentPercent,
      }
    : null;
}

const asTarget = (row: Row) => ({
  editionId: row.editionId,
  page: row.page,
  percent: row.percent,
  moderationStatus: row.moderationStatus as ModerationStatus,
});

function baseQuery(db: Database) {
  return db
    .select(rowSelection)
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .innerJoin(
      bookEditions,
      and(eq(bookEditions.bookId, comments.contentId), eq(bookEditions.id, comments.editionId)),
    );
}

type Row = Awaited<ReturnType<typeof baseQuery>>[number];

export type ListResult =
  | { ok: true; comments: CommentDto[]; nextCursor: string | null; hasSavedProgress: boolean }
  | { ok: false; code: "INVALID_CURSOR" | "NOT_FOUND" };

interface ListOptions {
  limit: number;
  cursor?: string;
  fromPercent?: number;
}

// Root comments in reading order: (percent, created_at, id). Keyset paging, so
// concurrent inserts never cause duplicates within one traversal.
export async function listRootComments(
  db: Database,
  userId: string,
  contentId: string,
  options: ListOptions,
): Promise<ListResult> {
  const scope = `c:${contentId}`;
  const cursor = options.cursor ? decodeCursor(options.cursor, scope) : null;
  if (options.cursor && !cursor) return { ok: false, code: "INVALID_CURSOR" };

  const after = cursor
    ? sql`(${comments.percent}, ${comments.createdAt}, ${comments.id}) > (${cursor.percent}, ${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
    : options.fromPercent !== undefined
      ? sql`${comments.percent} >= ${options.fromPercent}`
      : undefined;

  const rows = await baseQuery(db)
    .where(
      and(
        eq(comments.contentId, contentId),
        isNull(comments.parentId),
        isNull(comments.deletedAt),
        after,
      ),
    )
    .orderBy(asc(comments.percent), asc(comments.createdAt), asc(comments.id))
    .limit(options.limit + 1);

  const progress = await getProgress(db, userId, contentId);
  const reader = toReader(progress);
  const page = rows.slice(0, options.limit);
  const last = page.at(-1);
  return {
    ok: true,
    comments: page.map((row) => toCommentDto(row, evaluateVisibility(reader, asTarget(row)))),
    nextCursor:
      rows.length > options.limit && last
        ? encodeCursor({
            scope,
            percent: last.percent,
            createdAt: last.createdAtText,
            id: last.id,
          })
        : null,
    hasSavedProgress: reader !== null,
  };
}

// Replies of one root comment, oldest first. Their visibility is evaluated
// against the parent so a hidden parent starts its replies hidden too.
export async function listReplies(
  db: Database,
  userId: string,
  parentId: string,
  options: { limit: number; cursor?: string },
): Promise<ListResult> {
  const scope = `p:${parentId}`;
  const cursor = options.cursor ? decodeCursor(options.cursor, scope) : null;
  if (options.cursor && !cursor) return { ok: false, code: "INVALID_CURSOR" };

  const [parent] = await baseQuery(db).where(
    and(eq(comments.id, parentId), isNull(comments.parentId), isNull(comments.deletedAt)),
  );
  if (!parent) return { ok: false, code: "NOT_FOUND" };

  const rows = await baseQuery(db)
    .where(
      and(
        eq(comments.parentId, parentId),
        isNull(comments.deletedAt),
        cursor
          ? sql`(${comments.createdAt}, ${comments.id}) > (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(asc(comments.createdAt), asc(comments.id))
    .limit(options.limit + 1);

  const reader = toReader(await getProgress(db, userId, parent.contentId));
  const page = rows.slice(0, options.limit);
  const last = page.at(-1);
  const parentTarget = asTarget(parent);
  return {
    ok: true,
    comments: page.map((row) =>
      toCommentDto(row, evaluateVisibility(reader, asTarget(row), parentTarget)),
    ),
    nextCursor:
      rows.length > options.limit && last
        ? encodeCursor({ scope, percent: 0, createdAt: last.createdAtText, id: last.id })
        : null,
    hasSavedProgress: reader !== null,
  };
}

export type RevealResult =
  | { ok: true; status: "REVEALED"; comment: CommentDto }
  | { ok: true; status: "MODERATED"; id: string }
  | { ok: false; code: "NOT_FOUND" | "PROGRESS_REQUIRED" };

// Explicit "show spoiler". Nothing is stored: every call re-checks the current
// state and answers once. The progress gate is the only thing the reader may
// override. Operator hiding is never overridden: the answer is the status
// alone, with no body, image, translation or edition. A reply is judged on its
// own, so it opens even while its parent is hidden.
export async function revealComment(
  db: Database,
  userId: string,
  commentId: string,
): Promise<RevealResult> {
  const [row] = await baseQuery(db).where(
    and(eq(comments.id, commentId), isNull(comments.deletedAt)),
  );
  if (!row) return { ok: false, code: "NOT_FOUND" };

  if (isModerated(row.moderationStatus as ModerationStatus)) {
    return { ok: true, status: "MODERATED", id: row.id };
  }
  // Without a saved bookmark the reader has no position to compare against.
  if (!(await getProgress(db, userId, row.contentId))) {
    return { ok: false, code: "PROGRESS_REQUIRED" };
  }
  return { ok: true, status: "REVEALED", comment: toCommentDto(row, { kind: "VISIBLE" }) };
}
