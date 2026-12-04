import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { expect } from "vitest";
import { createDb } from "@/server/db/client";
import * as schema from "@/server/db/schema";

const url = process.env.TEST_DATABASE_URL;

// Integration tests must never run against development or production data.
if (!url || !/\/so_far_test(\?|$)/.test(url)) {
  throw new Error("TEST_DATABASE_URL must point to the so_far_test database");
}

export const { db, pool } = createDb(url);

export async function setupDatabase() {
  await migrate(db, { migrationsFolder: "./drizzle" });
}

export async function resetData() {
  await db.execute(sql`
    truncate table sessions, comment_likes, comments, user_contents,
      book_editions, books, contents, user_identities, users
      restart identity cascade
  `);
}

type PgError = { code?: string; constraint?: string };

// Asserts that a statement fails with a PostgreSQL error code, optionally
// naming the violated constraint. Drizzle wraps driver errors in `cause`.
export async function expectViolation(
  promise: Promise<unknown>,
  code: "23505" | "23503" | "23514" | "23502",
  constraint?: string,
) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e as { cause?: PgError } & PgError,
  );
  expect(error, "statement should have been rejected").toBeDefined();
  const pg = error?.cause ?? error;
  expect(pg?.code).toBe(code);
  if (constraint) expect(pg?.constraint).toBe(constraint);
}

let counter = 0;
const next = () => ++counter;

export async function createUser(language: "ko" | "en" = "ko") {
  const [user] = await db
    .insert(schema.users)
    .values({ nickname: `reader${next()}`, preferredLanguage: language })
    .returning();
  return user!;
}

export async function createBook(
  edition: Partial<typeof schema.bookEditions.$inferInsert> = {},
) {
  const [content] = await db
    .insert(schema.contents)
    .values({ contentType: "BOOK", titleKo: `책${next()}` })
    .returning();
  await db
    .insert(schema.books)
    .values({ contentId: content!.id, author: "author" });
  const [created] = await db
    .insert(schema.bookEditions)
    .values({
      bookId: content!.id,
      title: "edition",
      language: "ko",
      format: "PAPER",
      totalPages: 320,
      ...edition,
    })
    .returning();
  return { contentId: content!.id, editionId: created!.id };
}

// Public work number of a content, as the URL segment the handlers expect.
export async function noOf(contentId: string) {
  const [row] = await db
    .select({ no: schema.contents.contentNo })
    .from(schema.contents)
    .where(eq(schema.contents.id, contentId));
  return String(row!.no);
}

export async function createComment(
  values: Partial<typeof schema.comments.$inferInsert> &
    Pick<typeof schema.comments.$inferInsert, "contentId" | "editionId" | "userId">,
) {
  const [comment] = await db
    .insert(schema.comments)
    .values({ percent: 10, content: "hello", ...values })
    .returning();
  return comment!;
}
