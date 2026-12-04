import { contentNoSchema, saveProgressSchema } from "@/lib/schemas";
import { isSameOrigin } from "../auth/csrf";
import { getCurrentUser } from "../auth/sessions";
import type { Database } from "../db/client";
import { errorResponse, jsonResponse, parseJsonBody } from "../http";
import { createRateLimiter, type RateLimiter } from "../rate-limit";
import {
  findContentIdByNo,
  getProgress,
  listReading,
  saveProgress,
  toProgressDto,
} from "../services/progress";

async function resolveContentId(db: Database, contentNo: string) {
  const no = contentNoSchema.safeParse(contentNo);
  return no.success ? findContentIdByNo(db, no.data) : null;
}

const saveLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });

export async function handleGetProgress(request: Request, db: Database, contentNo: string) {
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");
  const contentId = await resolveContentId(db, contentNo);
  if (!contentId) return errorResponse(404, "NOT_FOUND");

  // No saved progress yet is a normal state, not an error: the UI asks the
  // reader to set a bookmark before showing comments.
  const row = await getProgress(db, user.id, contentId);
  return jsonResponse({ progress: row ? toProgressDto(row) : null });
}

export async function handleSaveProgress(
  request: Request,
  db: Database,
  contentNo: string,
  limiter: RateLimiter = saveLimiter,
) {
  if (!isSameOrigin(request)) return errorResponse(403, "AUTH_CSRF_REJECTED");
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");

  const limit = limiter.consume(`user:${user.id}`);
  if (!limit.allowed) {
    return errorResponse(429, "RATE_LIMITED", undefined, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  const contentId = await resolveContentId(db, contentNo);
  if (!contentId) return errorResponse(404, "NOT_FOUND");
  const body = await parseJsonBody(request, saveProgressSchema);
  if ("error" in body) return body.error;

  // The owner is always the session user; the body cannot name another user.
  const result = await saveProgress(db, user.id, contentId, body.data);
  if (!result.ok) {
    const status = result.code === "NOT_FOUND" || result.code === "EDITION_NOT_FOUND" ? 404 : 400;
    return errorResponse(status, result.code);
  }
  return jsonResponse({
    progress: toProgressDto(result.progress),
    editionChanged: result.editionChanged,
  });
}

export async function handleListMyContents(request: Request, db: Database) {
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");
  return jsonResponse({ contents: await listReading(db, user.id) });
}
