import { and, desc, eq, sql } from "drizzle-orm";
import { resolveProgress, type ProgressErrorCode } from "@/lib/progress";
import type { z } from "zod";
import type { saveProgressSchema } from "@/lib/schemas";
import type { Database } from "../db/client";
import { bookEditions, books, contents, userContents } from "../db/schema";

export type SaveProgressInput = z.infer<typeof saveProgressSchema>;
type ProgressRow = typeof userContents.$inferSelect;

export function toProgressDto(row: ProgressRow) {
  return {
    contentId: row.contentId,
    editionId: row.editionId,
    progressType: row.progressType,
    currentPage: row.currentPage,
    currentPercent: row.currentPercent,
    status: row.status,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    updatedAt: row.updatedAt,
  };
}

export async function getProgress(db: Database, userId: string, contentId: string) {
  const [row] = await db
    .select()
    .from(userContents)
    .where(and(eq(userContents.userId, userId), eq(userContents.contentId, contentId)));
  return row ?? null;
}

// Resolves the public work number to the internal id. Unknown numbers and
// non-book contents both yield null.
export async function findContentIdByNo(db: Database, contentNo: number) {
  const [row] = await db
    .select({ id: contents.id })
    .from(contents)
    .where(and(eq(contents.contentNo, contentNo), eq(contents.contentType, "BOOK")));
  return row?.id ?? null;
}

export async function contentExists(db: Database, contentId: string) {
  const [row] = await db
    .select({ id: contents.id })
    .from(contents)
    .where(and(eq(contents.id, contentId), eq(contents.contentType, "BOOK")));
  return !!row;
}

export type SaveProgressResult =
  | { ok: true; progress: ProgressRow; editionChanged: boolean }
  | { ok: false; code: "NOT_FOUND" | "EDITION_NOT_FOUND" | ProgressErrorCode };

// Saves the user's progress explicitly. The caller sends a value for the
// chosen edition; the server never converts a position between editions, so
// switching editions means the user supplies the new position. The percent for
// page mode is always derived here. One upsert statement keeps the previous
// value on failure and makes concurrent first saves safe.
export async function saveProgress(
  db: Database,
  userId: string,
  contentId: string,
  input: SaveProgressInput,
): Promise<SaveProgressResult> {
  if (!(await contentExists(db, contentId))) return { ok: false, code: "NOT_FOUND" };

  const [edition] = await db
    .select()
    .from(bookEditions)
    .where(and(eq(bookEditions.id, input.editionId), eq(bookEditions.bookId, contentId)));
  if (!edition) return { ok: false, code: "EDITION_NOT_FOUND" };

  const completed = input.completed === true;
  let resolved;
  if (completed) {
    // Finishing a work means 100%: the last page, or 100 percent.
    const type = "progressType" in input && input.progressType
      ? input.progressType
      : edition.totalPages
        ? "PAGE"
        : "PERCENT";
    resolved =
      type === "PAGE"
        ? resolveProgress({
            progressType: "PAGE",
            page: edition.totalPages ?? 0,
            totalPages: edition.totalPages,
          })
        : resolveProgress({ progressType: "PERCENT", percent: 100 });
  } else if (input.progressType === "PAGE") {
    resolved = resolveProgress({
      progressType: "PAGE",
      page: input.page,
      totalPages: edition.totalPages,
    });
  } else {
    resolved = resolveProgress({ progressType: "PERCENT", percent: (input as { percent: number }).percent });
  }
  if (!resolved.ok) return { ok: false, code: resolved.code };

  const previous = await getProgress(db, userId, contentId);
  const now = new Date();
  const values = {
    editionId: edition.id,
    progressType: resolved.progressType,
    currentPage: resolved.currentPage,
    currentPercent: resolved.currentPercent,
    status: completed ? "COMPLETED" : "READING",
  };

  const [row] = await db
    .insert(userContents)
    .values({ userId, contentId, ...values, startedAt: now, completedAt: completed ? now : null })
    .onConflictDoUpdate({
      target: [userContents.userId, userContents.contentId],
      set: {
        ...values,
        // Keep the original completion time if it is already completed.
        completedAt: completed
          ? sql`coalesce(${userContents.completedAt}, ${now.toISOString()}::timestamptz)`
          : null,
        updatedAt: now,
      },
    })
    .returning();

  return {
    ok: true,
    progress: row!,
    editionChanged: !!previous && previous.editionId !== edition.id,
  };
}

const READING_LIST_LIMIT = 50;

export async function listReading(db: Database, userId: string) {
  const rows = await db
    .select({
      progress: userContents,
      contentNo: contents.contentNo,
      titleKo: contents.titleKo,
      titleEn: contents.titleEn,
      originalTitle: contents.originalTitle,
      author: books.author,
      editionTitle: bookEditions.title,
      language: bookEditions.language,
      format: bookEditions.format,
      publisher: bookEditions.publisher,
      totalPages: bookEditions.totalPages,
    })
    .from(userContents)
    .innerJoin(contents, eq(contents.id, userContents.contentId))
    .innerJoin(books, eq(books.contentId, contents.id))
    .innerJoin(bookEditions, eq(bookEditions.id, userContents.editionId))
    .where(eq(userContents.userId, userId))
    .orderBy(desc(userContents.updatedAt), desc(userContents.contentId))
    .limit(READING_LIST_LIMIT);

  return rows.map((r) => ({
    content: {
      id: r.progress.contentId,
      contentNo: r.contentNo,
      title: { ko: r.titleKo, en: r.titleEn, original: r.originalTitle },
      author: r.author,
    },
    edition: {
      id: r.progress.editionId,
      title: r.editionTitle,
      language: r.language,
      format: r.format,
      publisher: r.publisher,
      totalPages: r.totalPages,
    },
    progress: toProgressDto(r.progress),
  }));
}
