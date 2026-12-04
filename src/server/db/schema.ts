import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// Logical schema: docs/data-model.md. Timestamps are UTC (timestamptz).
// No cascading deletes: account/content deletion follows an explicit policy (M4).

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const users = pgTable(
  "users",
  {
    id: id(),
    nickname: varchar("nickname", { length: 50 }).notNull(),
    profileImageUrl: text("profile_image_url"),
    preferredLanguage: varchar("preferred_language", { length: 2 }).notNull(),
    status: varchar("status", { length: 16 }).notNull().default("ACTIVE"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("users_language_check", sql`${t.preferredLanguage} in ('ko', 'en')`),
    check(
      "users_status_check",
      sql`${t.status} in ('ACTIVE', 'SUSPENDED', 'WITHDRAWN')`,
    ),
    check("users_nickname_check", sql`length(btrim(${t.nickname})) > 0`),
  ],
);

export const userIdentities = pgTable(
  "user_identities",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    issuer: text("issuer").notNull(),
    subject: text("subject").notNull(),
    provider: text("provider").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The verified (iss, sub) pair identifies a login; email is never a key.
    unique("user_identities_issuer_subject_uq").on(t.issuer, t.subject),
    index("user_identities_user_id_idx").on(t.userId),
  ],
);

// A content is a work and a thread. Only BOOK is enabled in the MVP;
// other types need an explicit later migration.
export const contents = pgTable(
  "contents",
  {
    id: id(),
    // Human-facing number for URLs and support. The UUID stays the internal
    // key; the number is assigned by the database when the row is created.
    contentNo: integer("content_no").generatedAlwaysAsIdentity().notNull(),
    contentType: varchar("content_type", { length: 16 }).notNull(),
    titleKo: text("title_ko"),
    titleEn: text("title_en"),
    originalTitle: text("original_title"),
    coverImageUrl: text("cover_image_url"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("contents_content_no_uq").on(t.contentNo),
    check("contents_type_check", sql`${t.contentType} = 'BOOK'`),
    check(
      "contents_title_check",
      sql`coalesce(length(btrim(${t.titleKo})), 0) > 0
        or coalesce(length(btrim(${t.titleEn})), 0) > 0
        or coalesce(length(btrim(${t.originalTitle})), 0) > 0`,
    ),
  ],
);

// 1:1 book details; the id equals contents.id. Matching content_type = 'BOOK'
// is enforced by the service layer in the same transaction as creation.
export const books = pgTable("books", {
  contentId: uuid("content_id")
    .primaryKey()
    .references(() => contents.id),
  author: text("author").notNull(),
});

export const bookEditions = pgTable(
  "book_editions",
  {
    id: id(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.contentId),
    isbn: varchar("isbn", { length: 13 }),
    title: text("title").notNull(),
    publisher: text("publisher"),
    language: varchar("language", { length: 8 }).notNull(),
    format: varchar("format", { length: 8 }).notNull(),
    totalPages: integer("total_pages"),
    coverImageUrl: text("cover_image_url"),
    sourceProvider: text("source_provider"),
    sourceItemId: text("source_item_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Enables composite FKs that keep a child's edition inside its own work.
    unique("book_editions_book_id_id_uq").on(t.bookId, t.id),
    // NULL isbn is allowed any number of times; a real isbn is unique.
    unique("book_editions_isbn_uq").on(t.isbn),
    unique("book_editions_source_uq").on(t.sourceProvider, t.sourceItemId),
    check("book_editions_isbn_check", sql`${t.isbn} ~ '^[0-9]{13}$'`),
    check(
      "book_editions_format_check",
      sql`${t.format} in ('PAPER', 'EBOOK', 'OTHER')`,
    ),
    check(
      "book_editions_total_pages_check",
      sql`${t.totalPages} is null or ${t.totalPages} > 0`,
    ),
    check(
      "book_editions_source_pair_check",
      sql`(${t.sourceProvider} is null) = (${t.sourceItemId} is null)`,
    ),
  ],
);

export const userContents = pgTable(
  "user_contents",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    contentId: uuid("content_id")
      .notNull()
      .references(() => contents.id),
    editionId: uuid("edition_id").notNull(),
    progressType: varchar("progress_type", { length: 8 }).notNull(),
    currentPage: integer("current_page"),
    currentPercent: smallint("current_percent").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("READING"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.contentId] }),
    foreignKey({
      columns: [t.contentId, t.editionId],
      foreignColumns: [bookEditions.bookId, bookEditions.id],
      name: "user_contents_edition_fk",
    }),
    check(
      "user_contents_progress_type_check",
      sql`${t.progressType} in ('PAGE', 'PERCENT')`,
    ),
    check(
      "user_contents_percent_check",
      sql`${t.currentPercent} between 0 and 100`,
    ),
    // page <= total_pages needs the edition row, so the service validates it.
    check(
      "user_contents_page_check",
      sql`(${t.progressType} = 'PAGE' and ${t.currentPage} is not null and ${t.currentPage} >= 0)
        or (${t.progressType} = 'PERCENT' and ${t.currentPage} is null)`,
    ),
    check(
      "user_contents_status_check",
      sql`${t.status} in ('READING', 'COMPLETED')`,
    ),
    check(
      "user_contents_completed_at_check",
      sql`(${t.status} = 'COMPLETED') = (${t.completedAt} is not null)`,
    ),
    index("user_contents_user_updated_idx").on(t.userId, t.updatedAt),
  ],
);

// page/percent/edition are a snapshot taken at write time. They are never
// updated by later changes to the author's own progress.
export const comments = pgTable(
  "comments",
  {
    id: id(),
    contentId: uuid("content_id")
      .notNull()
      .references(() => contents.id),
    editionId: uuid("edition_id").notNull(),
    parentId: uuid("parent_id"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    page: integer("page"),
    percent: smallint("percent").notNull(),
    content: text("content"),
    language: varchar("language", { length: 8 }),
    moderationStatus: varchar("moderation_status", { length: 16 })
      .notNull()
      .default("NORMAL"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    // Target of the parent composite FK so a reply stays in its parent's work.
    unique("comments_id_content_id_uq").on(t.id, t.contentId),
    foreignKey({
      columns: [t.contentId, t.editionId],
      foreignColumns: [bookEditions.bookId, bookEditions.id],
      name: "comments_edition_fk",
    }),
    foreignKey({
      columns: [t.parentId, t.contentId],
      foreignColumns: [t.id, t.contentId],
      name: "comments_parent_fk",
    }),
    check("comments_percent_check", sql`${t.percent} between 0 and 100`),
    check("comments_page_check", sql`${t.page} is null or ${t.page} >= 0`),
    check(
      "comments_moderation_check",
      sql`${t.moderationStatus} in ('NORMAL', 'FLAGGED', 'UNDER_REVIEW', 'HIDDEN')`,
    ),
    check(
      "comments_content_check",
      sql`${t.content} is null or length(btrim(${t.content})) > 0`,
    ),
    // Thread feed: root comments in reading order, stable within one percent.
    index("comments_root_feed_idx")
      .on(t.contentId, t.percent, t.createdAt, t.id)
      .where(sql`${t.parentId} is null and ${t.deletedAt} is null`),
    index("comments_replies_idx").on(t.parentId, t.createdAt, t.id),
    index("comments_user_id_idx").on(t.userId),
    index("comments_moderation_status_idx").on(t.moderationStatus),
  ],
);

export const commentLikes = pgTable(
  "comment_likes",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId] })],
);

// Server-side web sessions. Only a SHA-256 hash of the cookie value is stored,
// so a leaked table cannot be replayed. Deleting a row revokes the session.
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    tokenHash: text("token_hash").notNull(),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    unique("sessions_token_hash_uq").on(t.tokenHash),
    index("sessions_user_id_idx").on(t.userId),
  ],
);
