import { and, asc, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { isValidIsbn13 } from "@/lib/isbn";
import { authorTokens, isAuthorMatch, isTitleMatch } from "@/lib/matching";
import type { Database } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { bookEditions, books, contents } from "../db/schema";
import type { CatalogItem, CatalogProvider } from "../integrations/catalog/types";

export type RegisterTarget =
  | { type: "NEW_WORK" }
  | { type: "EXISTING_WORK"; contentId: string };

export type RegisterResult =
  | { ok: true; created: boolean; contentId: string; editionId: string }
  | {
      ok: false;
      code: "CATALOG_ITEM_NOT_FOUND" | "CATALOG_ITEM_INVALID" | "WORK_NOT_FOUND";
    };

async function findExistingEdition(
  db: Database,
  provider: string,
  itemId: string,
  isbn: string | null,
) {
  const sameSource = and(
    eq(bookEditions.sourceProvider, provider),
    eq(bookEditions.sourceItemId, itemId),
  );
  const [row] = await db
    .select()
    .from(bookEditions)
    .where(isbn ? or(eq(bookEditions.isbn, isbn), sameSource) : sameSource)
    .limit(1);
  return row ?? null;
}

// Provider data is validated before it reaches the database. Anything missing
// is stored as NULL rather than guessed: an ebook may have no ISBN or pages.
function normalizeItem(item: CatalogItem) {
  const title = item.title.trim();
  if (title.length === 0) return null;
  const language = item.language.trim().toLowerCase().slice(0, 8) || "und";
  return {
    title,
    author: item.author.trim(),
    publisher: item.publisher?.trim() || null,
    language,
    format: item.format,
    isbn: item.isbn13 && isValidIsbn13(item.isbn13) ? item.isbn13 : null,
    totalPages:
      Number.isInteger(item.totalPages) && (item.totalPages ?? 0) > 0
        ? item.totalPages
        : null,
  };
}

// Registers the chosen catalog item as an edition. Safe to repeat and safe
// under concurrent requests: an item that is already registered (same ISBN or
// same provider item id) returns the existing edition and creates nothing.
export async function registerBook(
  db: Database,
  provider: CatalogProvider,
  input: { providerItemId: string; target: RegisterTarget; userId: string },
  signal: AbortSignal,
): Promise<RegisterResult> {
  const item = await provider.getItem(input.providerItemId, { signal });
  if (!item) return { ok: false, code: "CATALOG_ITEM_NOT_FOUND" };
  const data = normalizeItem(item);
  if (!data) return { ok: false, code: "CATALOG_ITEM_INVALID" };

  const existing = await findExistingEdition(db, provider.id, item.providerItemId, data.isbn);
  if (existing) {
    return { ok: true, created: false, contentId: existing.bookId, editionId: existing.id };
  }

  if (input.target.type === "EXISTING_WORK") {
    const [work] = await db
      .select({ id: books.contentId })
      .from(books)
      .innerJoin(contents, eq(contents.id, books.contentId))
      .where(and(eq(books.contentId, input.target.contentId), eq(contents.contentType, "BOOK")));
    if (!work) return { ok: false, code: "WORK_NOT_FOUND" };
  }

  const edition = {
    title: data.title,
    publisher: data.publisher,
    language: data.language,
    format: data.format,
    totalPages: data.totalPages,
    isbn: data.isbn,
    sourceProvider: provider.id,
    sourceItemId: item.providerItemId,
  };

  try {
    return await db.transaction(async (tx) => {
      let contentId: string;
      if (input.target.type === "EXISTING_WORK") {
        contentId = input.target.contentId;
      } else {
        // The work's display title follows the edition's language.
        const [content] = await tx
          .insert(contents)
          .values({
            contentType: "BOOK",
            titleKo: data.language === "ko" ? data.title : null,
            titleEn: data.language === "en" ? data.title : null,
            originalTitle: data.language !== "ko" && data.language !== "en" ? data.title : null,
            createdBy: input.userId,
          })
          .returning({ id: contents.id });
        contentId = content!.id;
        await tx.insert(books).values({ contentId, author: data.author });
      }
      const [created] = await tx
        .insert(bookEditions)
        .values({ ...edition, bookId: contentId })
        .returning({ id: bookEditions.id });
      return { ok: true as const, created: true, contentId, editionId: created!.id };
    });
  } catch (error) {
    // Lost a race: the transaction rolled back, so nothing is left half-made.
    if (isUniqueViolation(error)) {
      const winner = await findExistingEdition(db, provider.id, item.providerItemId, data.isbn);
      if (winner) {
        return { ok: true, created: false, contentId: winner.bookId, editionId: winner.id };
      }
    }
    throw error;
  }
}

// Public work numbers for a set of content ids, for building /contents/:no links.
export async function getContentNos(db: Database, ids: string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ id: contents.id, contentNo: contents.contentNo })
    .from(contents)
    .where(inArray(contents.id, ids));
  return new Map(rows.map((r) => [r.id, r.contentNo]));
}

export async function getBook(db: Database, contentId: string) {
  const [work] = await db
    .select({
      id: contents.id,
      contentNo: contents.contentNo,
      titleKo: contents.titleKo,
      titleEn: contents.titleEn,
      originalTitle: contents.originalTitle,
      author: books.author,
    })
    .from(contents)
    .innerJoin(books, eq(books.contentId, contents.id))
    .where(and(eq(contents.id, contentId), eq(contents.contentType, "BOOK")));
  if (!work) return null;

  const editions = await db
    .select({
      id: bookEditions.id,
      title: bookEditions.title,
      publisher: bookEditions.publisher,
      language: bookEditions.language,
      format: bookEditions.format,
      totalPages: bookEditions.totalPages,
      isbn: bookEditions.isbn,
    })
    .from(bookEditions)
    .where(eq(bookEditions.bookId, contentId))
    .orderBy(asc(bookEditions.createdAt), asc(bookEditions.id));

  return {
    id: work.id,
    contentNo: work.contentNo,
    title: { ko: work.titleKo, en: work.titleEn, original: work.originalTitle },
    author: work.author,
    editions,
  };
}

export interface WorkSummary {
  id: string;
  contentNo: number;
  title: { ko: string | null; en: string | null; original: string | null };
  author: string;
  editions: { id: string; language: string; format: string; publisher: string | null }[];
}

// Escapes LIKE wildcards so user input is matched literally.
const likePattern = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;

async function loadSummaries(db: Database, ids: string[]) {
  if (ids.length === 0) return [];
  const [works, editions] = await Promise.all([
    db
      .select({
        id: contents.id,
        contentNo: contents.contentNo,
        titleKo: contents.titleKo,
        titleEn: contents.titleEn,
        originalTitle: contents.originalTitle,
        author: books.author,
      })
      .from(contents)
      .innerJoin(books, eq(books.contentId, contents.id))
      .where(and(inArray(contents.id, ids), eq(contents.contentType, "BOOK"))),
    db
      .select({
        id: bookEditions.id,
        bookId: bookEditions.bookId,
        title: bookEditions.title,
        language: bookEditions.language,
        format: bookEditions.format,
        publisher: bookEditions.publisher,
      })
      .from(bookEditions)
      .where(inArray(bookEditions.bookId, ids))
      .orderBy(asc(bookEditions.createdAt), asc(bookEditions.id)),
  ]);
  const byId = new Map(works.map((w) => [w.id, w]));
  return ids.flatMap((id) => {
    const w = byId.get(id);
    if (!w) return [];
    const own = editions.filter((e) => e.bookId === id);
    return [
      {
        summary: {
          id: w.id,
          contentNo: w.contentNo,
          title: { ko: w.titleKo, en: w.titleEn, original: w.originalTitle },
          author: w.author,
          editions: own.map(({ id: editionId, language, format, publisher }) => ({
            id: editionId, language, format, publisher,
          })),
        } satisfies WorkSummary,
        titles: [w.titleKo, w.titleEn, w.originalTitle, ...own.map((e) => e.title)].filter(
          (t): t is string => !!t,
        ),
      },
    ];
  });
}

const MAX_CANDIDATES = 5;

// Suggests registered works that may be the same as a catalog item: same
// author (any name order) and a matching title. Suggestions only; the user
// decides whether to link. The database prefilter narrows by the author's
// longest name token before the exact rules run in code.
export async function findCandidateWorks(
  db: Database,
  item: { title: string; author: string },
): Promise<WorkSummary[]> {
  const token = authorTokens(item.author).sort((a, b) => b.length - a.length)[0];
  if (!token) return [];

  const rows = await db
    .select({ id: books.contentId, author: books.author })
    .from(books)
    .where(ilike(books.author, likePattern(token)))
    .limit(50);
  const sameAuthor = rows.filter((r) => isAuthorMatch(r.author, item.author)).map((r) => r.id);

  const loaded = await loadSummaries(db, sameAuthor);
  return loaded
    .filter(({ titles }) => titles.some((t) => isTitleMatch(t, item.title)))
    .map(({ summary }) => summary)
    .slice(0, MAX_CANDIDATES);
}

// Finds registered works by title, edition title or author so a user can link a
// new edition to a work that automatic suggestions could not recognise (for
// example an author written in another script).
export async function searchWorks(db: Database, query: string): Promise<WorkSummary[]> {
  const pattern = likePattern(query);
  const rows = await db
    .selectDistinct({ id: contents.id, createdAt: contents.createdAt })
    .from(contents)
    .innerJoin(books, eq(books.contentId, contents.id))
    .leftJoin(bookEditions, eq(bookEditions.bookId, contents.id))
    .where(
      and(
        eq(contents.contentType, "BOOK"),
        or(
          ilike(contents.titleKo, pattern),
          ilike(contents.titleEn, pattern),
          ilike(contents.originalTitle, pattern),
          ilike(books.author, pattern),
          ilike(bookEditions.title, pattern),
        ),
      ),
    )
    .orderBy(desc(contents.createdAt), asc(contents.id))
    .limit(20);
  return (await loadSummaries(db, rows.map((r) => r.id))).map((l) => l.summary);
}
