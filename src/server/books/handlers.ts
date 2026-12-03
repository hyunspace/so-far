import { bookIdSchema, registerBookSchema } from "@/lib/schemas";
import { isSameOrigin } from "../auth/csrf";
import { getCurrentUser } from "../auth/sessions";
import type { Database } from "../db/client";
import { errorResponse, jsonResponse, parseJsonBody } from "../http";
import { getCatalogProvider } from "../integrations/catalog";
import type { CatalogProvider } from "../integrations/catalog/types";
import { createRateLimiter, type RateLimiter } from "../rate-limit";
import { getBook, registerBook } from "../services/books";

const DEFAULT_TIMEOUT_MS = 5000;

export interface BookDeps {
  getProvider: () => CatalogProvider;
  limiter: RateLimiter;
  timeoutMs?: number;
}

const defaultDeps: BookDeps = {
  getProvider: getCatalogProvider,
  limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
};

const NOT_FOUND_CODES = new Set(["CATALOG_ITEM_NOT_FOUND", "WORK_NOT_FOUND"]);

export async function handleRegisterBook(
  request: Request,
  db: Database,
  deps: BookDeps = defaultDeps,
): Promise<Response> {
  if (!isSameOrigin(request)) return errorResponse(403, "AUTH_CSRF_REJECTED");
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");

  const limit = deps.limiter.consume(`user:${user.id}`);
  if (!limit.allowed) {
    return errorResponse(429, "RATE_LIMITED", undefined, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  const body = await parseJsonBody(request, registerBookSchema);
  if ("error" in body) return body.error;

  let provider: CatalogProvider;
  try {
    provider = deps.getProvider();
  } catch {
    return errorResponse(503, "CATALOG_UNAVAILABLE");
  }

  try {
    const result = await registerBook(
      db,
      provider,
      { ...body.data, userId: user.id },
      AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    );
    if (!result.ok) {
      return errorResponse(NOT_FOUND_CODES.has(result.code) ? 404 : 502, result.code);
    }
    return jsonResponse(
      {
        registration: {
          contentId: result.contentId,
          editionId: result.editionId,
          created: result.created,
        },
      },
      result.created ? 201 : 200,
    );
  } catch {
    return errorResponse(502, "CATALOG_UNAVAILABLE");
  }
}

// Work metadata is public: signed-out visitors may view it (FR-01).
export async function handleGetBook(
  _request: Request,
  db: Database,
  bookId: string,
): Promise<Response> {
  const id = bookIdSchema.safeParse(bookId);
  if (!id.success) return errorResponse(404, "NOT_FOUND");
  const book = await getBook(db, id.data);
  if (!book) return errorResponse(404, "NOT_FOUND");
  return jsonResponse({ book });
}
