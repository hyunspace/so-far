import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import {
  createBook,
  createComment,
  createUser,
  db,
  expectViolation,
  pool,
  resetData,
  setupDatabase,
} from "./helpers";

beforeAll(setupDatabase);
beforeEach(resetData);
afterAll(() => pool.end());

describe("contents and books", () => {
  it("rejects content types other than BOOK", async () => {
    await expectViolation(
      db.insert(schema.contents).values({ contentType: "VIDEO", titleKo: "영화" }),
      "23514",
      "contents_type_check",
    );
  });

  it("requires at least one non-blank title", async () => {
    await expectViolation(
      db.insert(schema.contents).values({ contentType: "BOOK", titleKo: "  " }),
      "23514",
      "contents_title_check",
    );
  });

  it("assigns a unique, increasing public number and refuses a manual one", async () => {
    const [a, b] = await Promise.all([createBook(), createBook()]);
    const rows = await db
      .select({ id: schema.contents.id, no: schema.contents.contentNo })
      .from(schema.contents);
    expect(new Set(rows.map((r) => r.no)).size).toBe(2);
    expect(rows.map((r) => r.id).sort()).toEqual([a.contentId, b.contentId].sort());
    // GENERATED ALWAYS: the application can never pick or reuse a number.
    await expect(
      db.execute(sql`insert into contents (content_type, title_ko, content_no) values ('BOOK', 'x', 1)`),
    ).rejects.toThrow();
  });

  it("does not require titles to be unique", async () => {
    await createBook();
    await db
      .insert(schema.contents)
      .values({ contentType: "BOOK", titleKo: "same" });
    await db
      .insert(schema.contents)
      .values({ contentType: "BOOK", titleKo: "same" });
  });

  it("allows a book detail only for an existing content", async () => {
    await expectViolation(
      db.insert(schema.books).values({
        contentId: "00000000-0000-4000-8000-000000000000",
        author: "a",
      }),
      "23503",
    );
  });
});

describe("book editions", () => {
  it("rejects a duplicate ISBN", async () => {
    const { contentId } = await createBook({ isbn: "9788937460449" });
    await expectViolation(
      db.insert(schema.bookEditions).values({
        bookId: contentId,
        title: "dup",
        language: "ko",
        format: "PAPER",
        isbn: "9788937460449",
      }),
      "23505",
      "book_editions_isbn_uq",
    );
  });

  it("allows an ebook-only edition without ISBN or page count", async () => {
    const { contentId } = await createBook({
      format: "EBOOK",
      isbn: null,
      totalPages: null,
    });
    // A second edition with no ISBN at all must also be accepted.
    await db.insert(schema.bookEditions).values({
      bookId: contentId,
      title: "another",
      language: "en",
      format: "EBOOK",
    });
  });

  it("rejects malformed ISBN, non-positive pages and unknown formats", async () => {
    const { contentId } = await createBook();
    const base = { bookId: contentId, title: "x", language: "ko" } as const;
    await expectViolation(
      db.insert(schema.bookEditions).values({ ...base, format: "PAPER", isbn: "123" }),
      "23514",
      "book_editions_isbn_check",
    );
    await expectViolation(
      db.insert(schema.bookEditions).values({ ...base, format: "PAPER", totalPages: 0 }),
      "23514",
      "book_editions_total_pages_check",
    );
    await expectViolation(
      db.insert(schema.bookEditions).values({ ...base, format: "AUDIO" }),
      "23514",
      "book_editions_format_check",
    );
  });

  it("deduplicates by provider item id and requires both parts", async () => {
    const { contentId } = await createBook({
      sourceProvider: "aladin",
      sourceItemId: "42",
    });
    await expectViolation(
      db.insert(schema.bookEditions).values({
        bookId: contentId,
        title: "dup",
        language: "ko",
        format: "EBOOK",
        sourceProvider: "aladin",
        sourceItemId: "42",
      }),
      "23505",
      "book_editions_source_uq",
    );
    await expectViolation(
      db.insert(schema.bookEditions).values({
        bookId: contentId,
        title: "half",
        language: "ko",
        format: "EBOOK",
        sourceProvider: "aladin",
      }),
      "23514",
      "book_editions_source_pair_check",
    );
  });

  it("creates exactly one edition when the same ISBN is registered concurrently", async () => {
    const { contentId } = await createBook();
    const attempts = Array.from({ length: 8 }, () =>
      db.insert(schema.bookEditions).values({
        bookId: contentId,
        title: "race",
        language: "ko",
        format: "PAPER",
        isbn: "9780000000002",
      }),
    );
    const results = await Promise.allSettled(attempts);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rows = await db
      .select()
      .from(schema.bookEditions)
      .where(eq(schema.bookEditions.isbn, "9780000000002"));
    expect(rows).toHaveLength(1);
  });
});

describe("user_contents (saved progress)", () => {
  async function setup() {
    const user = await createUser();
    const book = await createBook();
    return { user, ...book };
  }
  const base = (s: Awaited<ReturnType<typeof setup>>) => ({
    userId: s.user.id,
    contentId: s.contentId,
    editionId: s.editionId,
  });

  it("accepts the 0 and 100 percent boundaries and rejects outside values", async () => {
    const s = await setup();
    await db.insert(schema.userContents).values({
      ...base(s),
      progressType: "PERCENT",
      currentPercent: 0,
    });
    await db
      .update(schema.userContents)
      .set({ currentPercent: 100 })
      .where(eq(schema.userContents.userId, s.user.id));
    await expectViolation(
      db
        .update(schema.userContents)
        .set({ currentPercent: 101 })
        .where(eq(schema.userContents.userId, s.user.id)),
      "23514",
      "user_contents_percent_check",
    );
    await expectViolation(
      db
        .update(schema.userContents)
        .set({ currentPercent: -1 })
        .where(eq(schema.userContents.userId, s.user.id)),
      "23514",
      "user_contents_percent_check",
    );
  });

  it("requires a page for PAGE mode and forbids one for PERCENT mode", async () => {
    const s = await setup();
    await expectViolation(
      db.insert(schema.userContents).values({
        ...base(s),
        progressType: "PAGE",
        currentPercent: 10,
      }),
      "23514",
      "user_contents_page_check",
    );
    await expectViolation(
      db.insert(schema.userContents).values({
        ...base(s),
        progressType: "PERCENT",
        currentPage: 12,
        currentPercent: 10,
      }),
      "23514",
      "user_contents_page_check",
    );
  });

  it("rejects an edition that belongs to a different work", async () => {
    const s = await setup();
    const other = await createBook();
    await expectViolation(
      db.insert(schema.userContents).values({
        ...base(s),
        editionId: other.editionId,
        progressType: "PERCENT",
        currentPercent: 5,
      }),
      "23503",
      "user_contents_edition_fk",
    );
  });

  it("keeps completed_at in sync with COMPLETED status, including un-completing", async () => {
    const s = await setup();
    await expectViolation(
      db.insert(schema.userContents).values({
        ...base(s),
        progressType: "PERCENT",
        currentPercent: 100,
        status: "COMPLETED",
      }),
      "23514",
      "user_contents_completed_at_check",
    );
    await db.insert(schema.userContents).values({
      ...base(s),
      progressType: "PERCENT",
      currentPercent: 100,
      status: "COMPLETED",
      completedAt: new Date(),
    });
    await expectViolation(
      db
        .update(schema.userContents)
        .set({ status: "READING" })
        .where(eq(schema.userContents.userId, s.user.id)),
      "23514",
      "user_contents_completed_at_check",
    );
    await db
      .update(schema.userContents)
      .set({ status: "READING", completedAt: null, currentPercent: 80 })
      .where(eq(schema.userContents.userId, s.user.id));
  });

  it("allows one progress row per user and work", async () => {
    const s = await setup();
    const row = {
      ...base(s),
      progressType: "PERCENT" as const,
      currentPercent: 1,
    };
    await db.insert(schema.userContents).values(row);
    await expectViolation(db.insert(schema.userContents).values(row), "23505");
  });
});

describe("comments", () => {
  async function setup() {
    const user = await createUser();
    const book = await createBook();
    return { user, ...book };
  }

  it("rejects out-of-range percent and negative pages", async () => {
    const s = await setup();
    const ids = { contentId: s.contentId, editionId: s.editionId, userId: s.user.id };
    await createComment({ ...ids, percent: 0 });
    await createComment({ ...ids, percent: 100 });
    await expectViolation(createComment({ ...ids, percent: 101 }), "23514", "comments_percent_check");
    await expectViolation(createComment({ ...ids, page: -1 }), "23514", "comments_page_check");
  });

  it("rejects an edition from another work", async () => {
    const s = await setup();
    const other = await createBook();
    await expectViolation(
      createComment({
        contentId: s.contentId,
        editionId: other.editionId,
        userId: s.user.id,
      }),
      "23503",
      "comments_edition_fk",
    );
  });

  it("requires a reply's parent to be in the same work", async () => {
    const s = await setup();
    const other = await createBook();
    const foreignParent = await createComment({
      contentId: other.contentId,
      editionId: other.editionId,
      userId: s.user.id,
    });
    await expectViolation(
      createComment({
        contentId: s.contentId,
        editionId: s.editionId,
        userId: s.user.id,
        parentId: foreignParent.id,
      }),
      "23503",
      "comments_parent_fk",
    );

    const parent = await createComment({
      contentId: s.contentId,
      editionId: s.editionId,
      userId: s.user.id,
    });
    const reply = await createComment({
      contentId: s.contentId,
      editionId: s.editionId,
      userId: s.user.id,
      parentId: parent.id,
    });
    expect(reply.parentId).toBe(parent.id);
  });

  it("allows replies on a different edition of the same work", async () => {
    const s = await setup();
    const { contentId } = s;
    const [ebook] = await db
      .insert(schema.bookEditions)
      .values({ bookId: contentId, title: "e", language: "en", format: "EBOOK" })
      .returning();
    const parent = await createComment({ contentId, editionId: s.editionId, userId: s.user.id });
    await createComment({
      contentId,
      editionId: ebook!.id,
      userId: s.user.id,
      parentId: parent.id,
    });
  });

  it("rejects an empty body but allows a body-less row for later image validation", async () => {
    const s = await setup();
    const ids = { contentId: s.contentId, editionId: s.editionId, userId: s.user.id };
    await expectViolation(createComment({ ...ids, content: "   " }), "23514", "comments_content_check");
    await createComment({ ...ids, content: null });
  });

  it("keeps the comment snapshot when the author's saved progress changes", async () => {
    const s = await setup();
    await db.insert(schema.userContents).values({
      userId: s.user.id,
      contentId: s.contentId,
      editionId: s.editionId,
      progressType: "PAGE",
      currentPage: 128,
      currentPercent: 40,
    });
    const comment = await createComment({
      contentId: s.contentId,
      editionId: s.editionId,
      userId: s.user.id,
      page: 128,
      percent: 40,
    });
    await db
      .update(schema.userContents)
      .set({ currentPage: 10, currentPercent: 3 })
      .where(eq(schema.userContents.userId, s.user.id));
    await db
      .update(schema.comments)
      .set({ content: "edited" })
      .where(eq(schema.comments.id, comment.id));
    const [row] = await db
      .select()
      .from(schema.comments)
      .where(eq(schema.comments.id, comment.id));
    expect(row).toMatchObject({ page: 128, percent: 40, content: "edited" });
  });

  it("does not cascade: a user with comments cannot be deleted", async () => {
    const s = await setup();
    await createComment({
      contentId: s.contentId,
      editionId: s.editionId,
      userId: s.user.id,
    });
    await expectViolation(
      db.delete(schema.users).where(eq(schema.users.id, s.user.id)),
      "23503",
    );
  });
});

describe("comment_likes", () => {
  it("rejects duplicates and makes concurrent identical likes idempotent", async () => {
    const user = await createUser();
    const book = await createBook();
    const comment = await createComment({ ...book, userId: user.id });
    const like = { commentId: comment.id, userId: user.id };

    await db.insert(schema.commentLikes).values(like);
    await expectViolation(db.insert(schema.commentLikes).values(like), "23505");

    await db.delete(schema.commentLikes);
    await Promise.all(
      Array.from({ length: 6 }, () =>
        db.insert(schema.commentLikes).values(like).onConflictDoNothing(),
      ),
    );
    const rows = await db
      .select()
      .from(schema.commentLikes)
      .where(and(eq(schema.commentLikes.commentId, comment.id)));
    expect(rows).toHaveLength(1);
  });
});

describe("users and identities", () => {
  it("rejects unsupported languages and statuses", async () => {
    await expectViolation(
      db.insert(schema.users).values({ nickname: "a", preferredLanguage: "fr" }),
      "23514",
      "users_language_check",
    );
    await expectViolation(
      db
        .insert(schema.users)
        .values({ nickname: "a", preferredLanguage: "ko", status: "BANNED" }),
      "23514",
      "users_status_check",
    );
  });

  it("maps one (issuer, subject) to exactly one user", async () => {
    const a = await createUser();
    const b = await createUser();
    const identity = { issuer: "https://issuer.example", subject: "sub-1", provider: "Google" };
    await db.insert(schema.userIdentities).values({ ...identity, userId: a.id });
    await expectViolation(
      db.insert(schema.userIdentities).values({ ...identity, userId: b.id }),
      "23505",
      "user_identities_issuer_subject_uq",
    );
    // A second login method for the same user is fine.
    await db
      .insert(schema.userIdentities)
      .values({ ...identity, subject: "sub-2", userId: a.id });
  });
});

describe("timestamps", () => {
  it("stores every timestamp column as timestamptz (UTC)", async () => {
    const result = await db.execute(sql`
      select table_name, column_name, data_type
      from information_schema.columns
      where table_schema = 'public'
        and data_type like 'timestamp%'
        and data_type <> 'timestamp with time zone'
    `);
    expect(result.rows).toEqual([]);
  });
});
