import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleCatalogSearch, type CatalogDeps } from "@/server/catalog/handlers";
import { handleSearchWorks } from "@/server/books/handlers";
import * as schema from "@/server/db/schema";
import { fixtureCatalog } from "@/server/integrations/catalog/fixture";
import { createRateLimiter } from "@/server/rate-limit";
import { createBook, db, noOf, pool, resetData, setupDatabase } from "./helpers";

beforeAll(setupDatabase);
beforeEach(() => {
  vi.stubEnv("APP_ENV", "development");
  return resetData();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

const deps = (): CatalogDeps => ({
  getProvider: () => fixtureCatalog,
  limiter: createRateLimiter({ limit: 1000, windowMs: 60_000 }),
});
type Work = { id: string; contentNo: number; title: { ko: string | null; en: string | null }; author: string; editions: { language: string; format: string }[] };
type SearchBody = { items: { providerItemId: string; registration: { status: string }; candidates: Work[] }[] };

async function registerWork(titleKo: string | null, titleEn: string | null, author: string, edition: Parameters<typeof createBook>[0] = {}) {
  const { contentId, editionId } = await createBook(edition);
  await db.update(schema.contents).set({ titleKo, titleEn }).where(eqId(contentId));
  await db.update(schema.books).set({ author }).where(eqBookId(contentId));
  return { contentId, editionId };
}
const eqId = (id: string) => eq(schema.contents.id, id);
const eqBookId = (id: string) => eq(schema.books.contentId, id);

async function search(q: string) {
  const res = await handleCatalogSearch(
    new Request(`http://localhost/api/v1/catalog/search?q=${encodeURIComponent(q)}`), db, deps());
  return (await res.json()) as SearchBody;
}
const works = async (q: string, limiter = createRateLimiter({ limit: 1000, windowMs: 60_000 })) =>
  handleSearchWorks(new Request(`http://localhost/api/v1/books?q=${encodeURIComponent(q)}`), db, limiter);

describe("same-work candidates in catalog search", () => {
  it("suggests a registered work with the same author and a matching title", async () => {
    const { contentId } = await registerWork("데미안", null, "Hesse, Hermann");
    const body = await search("데미안");
    const revised = body.items.find((i) => i.providerItemId === "demian-paper-2")!;
    expect(revised.registration.status).toBe("NEW");
    expect(revised.candidates.map((c) => c.id)).toEqual([contentId]);
    expect(revised.candidates[0]!.contentNo).toBe(Number(await noOf(contentId)));
    expect(revised.candidates[0]).toMatchObject({ author: "Hesse, Hermann", editions: [{ language: "ko", format: "PAPER" }] });
  });

  it("does not suggest a work by another author with the same title", async () => {
    await registerWork("데미안", null, "Someone Else");
    const body = await search("데미안");
    expect(body.items.every((i) => i.candidates.length === 0)).toBe(true);
  });

  it("does not suggest a work with the same author but an unrelated title", async () => {
    await registerWork("싯다르타", null, "Hermann Hesse");
    const body = await search("데미안");
    expect(body.items.every((i) => i.candidates.length === 0)).toBe(true);
  });

  it("gives no suggestions for items that are already registered", async () => {
    await registerWork("데미안", null, "Hermann Hesse", { isbn: "9780000000019" });
    const body = await search("978-0-00-000001-9");
    expect(body.items[0]).toMatchObject({ registration: { status: "REGISTERED" }, candidates: [] });
  });

  it("matches via an edition title as well as the work title", async () => {
    await registerWork("Demian", null, "Hermann Hesse", { title: "데미안" });
    const body = await search("데미안");
    expect(body.items.find((i) => i.providerItemId === "demian-paper")!.candidates).toHaveLength(1);
  });

  it("cannot recognise an author written in another script, so the user searches works instead", async () => {
    const { contentId } = await registerWork("데미안", null, "헤르만 헤세");
    const body = await search("demian");
    expect(body.items.find((i) => i.providerItemId === "demian-ebook")!.candidates).toEqual([]);
    expect(((await (await works("데미안")).json()) as { works: Work[] }).works.map((w) => w.id)).toEqual([contentId]);
  });

  it("limits suggestions to five", async () => {
    for (let i = 0; i < 7; i++) await registerWork("데미안", null, "Hermann Hesse");
    const body = await search("데미안");
    expect(body.items.find((i) => i.providerItemId === "demian-paper")!.candidates).toHaveLength(5);
  });
});

describe("GET /books?q= (registered work search)", () => {
  it("finds works by Korean title, English title, author and edition title, ignoring case", async () => {
    const { contentId } = await registerWork("데미안", "Demian", "Hermann Hesse", { title: "Edition Title" });
    for (const q of ["데미안", "DEMIAN", "hesse", "edition title"]) {
      const res = await works(q);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(((await res.json()) as { works: Work[] }).works.map((w) => w.id)).toEqual([contentId]);
    }
  });

  it("returns an empty list when nothing matches", async () => {
    await registerWork("데미안", null, "Hermann Hesse");
    expect(((await (await works("zzzz")).json()) as { works: Work[] }).works).toEqual([]);
  });

  it("treats % and _ literally instead of as wildcards", async () => {
    await registerWork("데미안", null, "Hermann Hesse");
    for (const q of ["%", "_", "데%안", "100%"]) {
      expect(((await (await works(q)).json()) as { works: Work[] }).works).toEqual([]);
    }
    await registerWork("100% 순수", null, "Someone");
    expect(((await (await works("100%")).json()) as { works: Work[] }).works).toHaveLength(1);
  });

  it("lists each work once with all its editions, even when several editions match", async () => {
    const { contentId } = await registerWork("데미안", null, "Hermann Hesse", { title: "데미안" });
    await db.insert(schema.bookEditions).values({ bookId: contentId, title: "데미안 전자책", language: "ko", format: "EBOOK" });
    const result = ((await (await works("데미안")).json()) as { works: Work[] }).works;
    expect(result).toHaveLength(1);
    expect(result[0]!.editions.map((e) => e.format)).toEqual(["PAPER", "EBOOK"]);
  });

  it("returns at most 20 works and hides internal fields", async () => {
    for (let i = 0; i < 25; i++) await registerWork(`공통 제목 ${i}`, null, "A");
    const result = ((await (await works("공통 제목")).json()) as { works: Work[] }).works;
    expect(result).toHaveLength(20);
    expect(JSON.stringify(result)).not.toMatch(/createdBy|source|isbn|cover/i);
  });

  it("rejects missing, blank and oversized queries", async () => {
    for (const q of ["", "   ", "a".repeat(101)]) expect((await works(q)).status).toBe(400);
  });

  it("limits requests per client", async () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect((await works("a", limiter)).status).toBe(200);
    expect((await works("a", limiter)).status).toBe(429);
  });
});
