import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleDevLogin } from "@/server/auth/handlers";
import { handleGetBook, handleRegisterBook, type BookDeps } from "@/server/books/handlers";
import * as schema from "@/server/db/schema";
import { fixtureCatalog } from "@/server/integrations/catalog/fixture";
import type { CatalogItem, CatalogProvider } from "@/server/integrations/catalog/types";
import { createRateLimiter } from "@/server/rate-limit";
import { db, noOf, pool, resetData, setupDatabase } from "./helpers";

beforeAll(setupDatabase);
beforeEach(() => {
  vi.stubEnv("APP_ENV", "development");
  return resetData();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

const origin = "http://localhost:3000";
const deps = (overrides: Partial<BookDeps> = {}): BookDeps => ({
  getProvider: () => fixtureCatalog,
  limiter: createRateLimiter({ limit: 1000, windowMs: 60_000 }),
  ...overrides,
});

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

const post = (body: unknown, cookie?: string, headers: Record<string, string> = { origin }) =>
  new Request(`${origin}/api/v1/books`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const newWork = (providerItemId: string) => ({ providerItemId, target: { type: "NEW_WORK" } });

type Registration = { registration: { contentId: string; contentNo: number; editionId: string; created: boolean } };
const count = async (table: typeof schema.contents | typeof schema.bookEditions | typeof schema.books) =>
  (await db.select().from(table)).length;

function providerOf(items: Partial<CatalogItem>[]): CatalogProvider {
  const full = items.map((i, n) => ({
    provider: "custom", providerItemId: `item-${n}`, title: "Title", author: "Author",
    publisher: null, language: "ko", format: "PAPER" as const, isbn13: null,
    totalPages: null, coverImageUrl: null, ...i,
  }));
  return {
    id: "custom",
    search: async () => full,
    getItem: async (id) => full.find((i) => i.providerItemId === id) ?? null,
  };
}

describe("POST /books", () => {
  it("requires login, a same-origin request and a valid body", async () => {
    const { cookie } = await login();
    expect((await handleRegisterBook(post(newWork("demian-paper")), db, deps())).status).toBe(401);
    expect((await handleRegisterBook(post(newWork("demian-paper"), cookie, { origin: "https://evil.example" }), db, deps())).status).toBe(403);
    for (const body of [{}, { providerItemId: "" }, { providerItemId: "x" }, { providerItemId: "x", target: { type: "OTHER" } },
      { ...newWork("x"), provider: "evil" }, { providerItemId: "x", target: { type: "EXISTING_WORK", contentId: "nope" } }, "not json"]) {
      expect((await handleRegisterBook(post(body, cookie), db, deps())).status).toBe(400);
    }
    expect(await count(schema.contents)).toBe(0);
  });

  it("registers an ebook-only work with no ISBN, pages or publisher", async () => {
    const { cookie, userId } = await login();
    const res = await handleRegisterBook(post(newWork("demian-ebook"), cookie), db, deps());
    expect(res.status).toBe(201);
    const { registration } = (await res.json()) as Registration;
    expect(registration.created).toBe(true);
    expect(registration.contentNo).toBe(Number(await noOf(registration.contentId)));

    const [content] = await db.select().from(schema.contents).where(eq(schema.contents.id, registration.contentId));
    expect(content).toMatchObject({ contentType: "BOOK", titleEn: "Demian", titleKo: null, createdBy: userId, coverImageUrl: null });
    const [edition] = await db.select().from(schema.bookEditions);
    expect(edition).toMatchObject({
      id: registration.editionId, bookId: registration.contentId, format: "EBOOK", isbn: null,
      totalPages: null, publisher: null, language: "en", sourceProvider: "fixture", sourceItemId: "demian-ebook",
    });
    expect((await db.select().from(schema.books))[0]).toMatchObject({ author: "Hermann Hesse" });
  });

  it("registers a paper edition with its ISBN and page count and no cover", async () => {
    const { cookie } = await login();
    await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps());
    expect((await db.select().from(schema.bookEditions))[0]).toMatchObject({
      isbn: "9780000000019", totalPages: 320, format: "PAPER", language: "ko", coverImageUrl: null,
    });
    expect((await db.select().from(schema.contents))[0]).toMatchObject({ titleKo: "데미안", titleEn: null });
  });

  it("is idempotent: repeating a request returns the same registration", async () => {
    const { cookie } = await login();
    const first = (await (await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps())).json()) as Registration;
    const again = await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps());
    expect(again.status).toBe(200);
    const body = (await again.json()) as Registration;
    expect(body.registration).toEqual({ ...first.registration, created: false });
    expect(await count(schema.contents)).toBe(1);
    expect(await count(schema.bookEditions)).toBe(1);
  });

  it("adds an edition to an existing work, linking a Korean and an English edition", async () => {
    const { cookie } = await login();
    const ko = (await (await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps())).json()) as Registration;
    const res = await handleRegisterBook(
      post({ providerItemId: "demian-ebook", target: { type: "EXISTING_WORK", contentId: ko.registration.contentId } }, cookie),
      db, deps(),
    );
    expect(res.status).toBe(201);
    expect(((await res.json()) as Registration).registration.contentId).toBe(ko.registration.contentId);
    expect(await count(schema.contents)).toBe(1);
    expect(await count(schema.bookEditions)).toBe(2);
  });

  it("returns the existing registration even when asked to put the item elsewhere", async () => {
    const { cookie } = await login();
    const a = (await (await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps())).json()) as Registration;
    const b = (await (await handleRegisterBook(post(newWork("little-prince-paper"), cookie), db, deps())).json()) as Registration;
    const res = await handleRegisterBook(
      post({ providerItemId: "demian-paper", target: { type: "EXISTING_WORK", contentId: b.registration.contentId } }, cookie),
      db, deps(),
    );
    expect(((await res.json()) as Registration).registration.contentId).toBe(a.registration.contentId);
    expect(await count(schema.bookEditions)).toBe(2);
  });

  it("rejects an unknown work or catalog item without creating anything", async () => {
    const { cookie } = await login();
    const ghost = "00000000-0000-4000-8000-00000000dead";
    const noWork = await handleRegisterBook(post({ providerItemId: "demian-paper", target: { type: "EXISTING_WORK", contentId: ghost } }, cookie), db, deps());
    expect(noWork.status).toBe(404);
    expect(((await noWork.json()) as { error: { code: string } }).error.code).toBe("WORK_NOT_FOUND");
    const noItem = await handleRegisterBook(post(newWork("does-not-exist"), cookie), db, deps());
    expect(noItem.status).toBe(404);
    expect(await count(schema.contents)).toBe(0);
    expect(await count(schema.bookEditions)).toBe(0);
  });

  it("creates exactly one work when the same item is registered concurrently", async () => {
    const users = await Promise.all(["u1", "u2", "u3", "u4"].map((n) => login(n)));
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        handleRegisterBook(post(newWork("demian-paper"), users[i % 4]!.cookie), db, deps()),
      ),
    );
    const bodies = await Promise.all(results.map((r) => r.json() as Promise<Registration>));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 200)).toHaveLength(7);
    expect(new Set(bodies.map((b) => b.registration.editionId)).size).toBe(1);
    expect(await count(schema.contents)).toBe(1);
    expect(await count(schema.books)).toBe(1);
    expect(await count(schema.bookEditions)).toBe(1);
  });

  it("treats two provider items with the same ISBN as one edition", async () => {
    const { cookie } = await login();
    const provider = providerOf([
      { providerItemId: "a", isbn13: "9780000000019" },
      { providerItemId: "b", isbn13: "9780000000019" },
    ]);
    const first = (await (await handleRegisterBook(post(newWork("a"), cookie), db, deps({ getProvider: () => provider }))).json()) as Registration;
    const second = (await (await handleRegisterBook(post(newWork("b"), cookie), db, deps({ getProvider: () => provider }))).json()) as Registration;
    expect(second.registration).toEqual({ ...first.registration, created: false });
    expect(await count(schema.bookEditions)).toBe(1);
  });

  it("stores bad provider data as NULL instead of failing or guessing", async () => {
    const { cookie } = await login();
    const provider = providerOf([{ providerItemId: "x", isbn13: "9780000000010", totalPages: -5, publisher: "  ", language: "KO" }]);
    const res = await handleRegisterBook(post(newWork("x"), cookie), db, deps({ getProvider: () => provider }));
    expect(res.status).toBe(201);
    expect((await db.select().from(schema.bookEditions))[0]).toMatchObject({ isbn: null, totalPages: null, publisher: null, language: "ko" });
  });

  it("refuses an item without a title", async () => {
    const { cookie } = await login();
    const provider = providerOf([{ providerItemId: "blank", title: "   " }]);
    const res = await handleRegisterBook(post(newWork("blank"), cookie), db, deps({ getProvider: () => provider }));
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("CATALOG_ITEM_INVALID");
    expect(await count(schema.contents)).toBe(0);
  });

  it("reports provider failures without leaking details and leaves no data", async () => {
    const { cookie } = await login();
    const failing: CatalogProvider = { id: "broken", search: async () => [], getItem: () => Promise.reject(new Error("key abc123")) };
    const res = await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps({ getProvider: () => failing }));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("abc123");
    expect(await count(schema.contents)).toBe(0);
  });

  it("limits registrations per user", async () => {
    const { cookie } = await login();
    const limited = deps({ limiter: createRateLimiter({ limit: 1, windowMs: 60_000 }) });
    expect((await handleRegisterBook(post(newWork("demian-paper"), cookie), db, limited)).status).toBe(201);
    expect((await handleRegisterBook(post(newWork("demian-ebook"), cookie), db, limited)).status).toBe(429);
  });

  it("is unavailable in production", async () => {
    const { cookie } = await login();
    vi.stubEnv("APP_ENV", "production");
    const { getCatalogProvider } = await import("@/server/integrations/catalog");
    const res = await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps({ getProvider: getCatalogProvider }));
    expect(res.status).toBe(503);
    expect(await count(schema.contents)).toBe(0);
  });
});

describe("GET /books/:bookId", () => {
  it("shows a work and all its editions to signed-out visitors", async () => {
    const { cookie } = await login();
    const ko = (await (await handleRegisterBook(post(newWork("demian-paper"), cookie), db, deps())).json()) as Registration;
    await handleRegisterBook(post({ providerItemId: "demian-ebook", target: { type: "EXISTING_WORK", contentId: ko.registration.contentId } }, cookie), db, deps());

    const res = await handleGetBook(new Request(`${origin}/api/v1/books/x`), db, ko.registration.contentId);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const { book } = (await res.json()) as { book: { id: string; title: { ko: string | null }; author: string; editions: { format: string; isbn: string | null; totalPages: number | null; publisher: string | null }[] } };
    expect(book).toMatchObject({ id: ko.registration.contentId, title: { ko: "데미안" }, author: "Hermann Hesse" });
    expect(book.editions.map((e) => e.format)).toEqual(["PAPER", "EBOOK"]);
    expect(book.editions[1]).toMatchObject({ isbn: null, totalPages: null, publisher: null });
    expect(JSON.stringify(book)).not.toMatch(/createdBy|source|cover/i);
  });

  it("returns 404 for unknown and malformed ids", async () => {
    for (const id of ["00000000-0000-4000-8000-00000000dead", "not-a-uuid", ""]) {
      expect((await handleGetBook(new Request(`${origin}/x`), db, id)).status).toBe(404);
    }
  });
});
