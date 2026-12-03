import { catalogSearchSchema } from "@/lib/schemas";
import { getCurrentUser } from "../auth/sessions";
import type { Database } from "../db/client";
import { errorResponse, jsonResponse } from "../http";
import { getCatalogProvider } from "../integrations/catalog";
import type { CatalogProvider } from "../integrations/catalog/types";
import { createRateLimiter, type RateLimiter } from "../rate-limit";
import { searchCatalog } from "../services/catalog";

const DEFAULT_SEARCH_TIMEOUT_MS = 5000;

export interface CatalogDeps {
  getProvider: () => CatalogProvider;
  limiter: RateLimiter;
  timeoutMs?: number;
}

// Search is open to signed-out visitors (FR-01), so it is limited per user or
// per client address. Behind a reverse proxy the address header is only
// trustworthy once the proxy is configured to overwrite it (M4).
const defaultDeps: CatalogDeps = {
  getProvider: getCatalogProvider,
  limiter: createRateLimiter({ limit: 30, windowMs: 60_000 }),
};

export async function rateLimitKey(request: Request, db: Database) {
  const user = await getCurrentUser(db, request);
  if (user) return `user:${user.id}`;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return `ip:${forwarded || "unknown"}`;
}

export async function handleCatalogSearch(
  request: Request,
  db: Database,
  deps: CatalogDeps = defaultDeps,
): Promise<Response> {
  const limit = deps.limiter.consume(await rateLimitKey(request, db));
  if (!limit.allowed) {
    return errorResponse(429, "RATE_LIMITED", undefined, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = catalogSearchSchema.safeParse(params);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "(query)"))];
    return errorResponse(400, "VALIDATION_FAILED", fields);
  }

  let provider: CatalogProvider;
  try {
    provider = deps.getProvider();
  } catch {
    return errorResponse(503, "CATALOG_UNAVAILABLE");
  }

  try {
    const items = await searchCatalog(
      db,
      provider,
      parsed.data.q,
      AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_SEARCH_TIMEOUT_MS),
    );
    return jsonResponse({ items });
  } catch {
    // Provider failures and timeouts are reported without upstream details.
    return errorResponse(502, "CATALOG_UNAVAILABLE");
  }
}
