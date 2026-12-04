import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleCatalogSearch, type CatalogDeps } from "@/server/catalog/handlers";
import { fixtureCatalog } from "@/server/integrations/catalog/fixture";
import type { CatalogProvider } from "@/server/integrations/catalog/types";
import { createRateLimiter } from "@/server/rate-limit";
import { createBook, db, noOf, pool, resetData, setupDatabase } from "./helpers";

beforeAll(setupDatabase);
beforeEach(() => {
  vi.stubEnv("APP_ENV", "development");
  return resetData();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

const deps = (overrides: Partial<CatalogDeps> = {}): CatalogDeps => ({
  getProvider: () => fixtureCatalog,
  limiter: createRateLimiter({ limit: 100, windowMs: 60_000 }),
  ...overrides,
});
const req = (query: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000/api/v1/catalog/search?${query}`, { headers });
type Body = { items: { providerItemId: string; registration: { status: string; contentId?: string; contentNo?: number; editionId?: string } }[] };

describe("GET /catalog/search", () => {
  it("works for signed-out visitors and is not cached", async () => {
    const res = await handleCatalogSearch(req("q=%EB%8D%B0%EB%AF%B8%EC%95%88"), db, deps());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = (await res.json()) as Body;
    expect(body.items.map((i) => i.providerItemId)).toEqual(["demian-paper", "demian-paper-2"]);
    expect(body.items.every((i) => i.registration.status === "NEW")).toBe(true);
  });

  it("marks results already registered by ISBN", async () => {
    const { contentId, editionId } = await createBook({ isbn: "9780000000019" });
    const res = await handleCatalogSearch(req("q=978-0-00-000001-9"), db, deps());
    const body = (await res.json()) as Body;
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.registration).toEqual({ status: "REGISTERED", contentId, contentNo: await noOf(contentId).then(Number), editionId });
  });

  it("marks results already registered by provider item id, even without ISBN", async () => {
    const { contentId, editionId } = await createBook({
      format: "EBOOK",
      isbn: null,
      totalPages: null,
      sourceProvider: "fixture",
      sourceItemId: "demian-ebook",
    });
    const body = (await (await handleCatalogSearch(req("q=demian"), db, deps())).json()) as Body;
    expect(body.items[0]!.registration).toEqual({ status: "REGISTERED", contentId, contentNo: await noOf(contentId).then(Number), editionId });
  });

  it("does not treat another provider's item id or a different ISBN as a match", async () => {
    await createBook({ sourceProvider: "aladin", sourceItemId: "demian-paper", isbn: "9780000000040" });
    const body = (await (await handleCatalogSearch(req("q=%EB%8D%B0%EB%AF%B8%EC%95%88"), db, deps())).json()) as Body;
    expect(body.items.every((i) => i.registration.status === "NEW")).toBe(true);
  });

  it("rejects missing, blank and oversized queries without echoing them", async () => {
    for (const q of ["", "q=", "q=%20%20", `q=${"a".repeat(101)}`, "q=a&x=1"]) {
      const res = await handleCatalogSearch(req(q), db, deps());
      expect(res.status).toBe(400);
      const text = await res.text();
      expect(JSON.parse(text).error.code).toBe("VALIDATION_FAILED");
      expect(text).not.toContain("a".repeat(101));
    }
  });

  it("limits requests per client and reports Retry-After", async () => {
    const limited = deps({ limiter: createRateLimiter({ limit: 2, windowMs: 60_000 }) });
    const call = (ip: string) => handleCatalogSearch(req("q=demian", { "x-forwarded-for": ip }), db, limited);
    expect((await call("1.1.1.1")).status).toBe(200);
    expect((await call("1.1.1.1")).status).toBe(200);
    const blocked = await call("1.1.1.1");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toMatch(/^\d+$/);
    expect((await blocked.json() as { error: { code: string } }).error.code).toBe("RATE_LIMITED");
    expect((await call("2.2.2.2")).status).toBe(200);
  });

  it("reports provider failures and timeouts as CATALOG_UNAVAILABLE without leaking details", async () => {
    const failing: CatalogProvider = {
      id: "broken",
      getItem: async () => null,
      search: () => Promise.reject(new Error("secret upstream key abc123")),
    };
    const res = await handleCatalogSearch(req("q=demian"), db, deps({ getProvider: () => failing }));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).toContain("CATALOG_UNAVAILABLE");
    expect(text).not.toContain("abc123");
  });

  it("aborts a slow provider after the timeout", async () => {
    const slow: CatalogProvider = {
      id: "slow",
      getItem: async () => null,
      search: (_q, { signal }) =>
        new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    };
    const res = await handleCatalogSearch(
      req("q=demian"),
      db,
      deps({ getProvider: () => slow, timeoutMs: 50 }),
    );
    expect(res.status).toBe(502);
  });

  it("is unavailable in production because the only provider is a dev fixture", async () => {
    vi.stubEnv("APP_ENV", "production");
    const { getCatalogProvider } = await import("@/server/integrations/catalog");
    const res = await handleCatalogSearch(req("q=demian"), db, deps({ getProvider: getCatalogProvider }));
    expect(res.status).toBe(503);
    expect((await res.json() as { error: { code: string } }).error.code).toBe("CATALOG_UNAVAILABLE");
  });
});
