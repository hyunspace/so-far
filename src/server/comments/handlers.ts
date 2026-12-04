import type { z } from "zod";
import { contentIdSchema, contentNoSchema, listCommentsQuerySchema, listRepliesQuerySchema } from "@/lib/schemas";
import { isSameOrigin } from "../auth/csrf";
import { getCurrentUser } from "../auth/sessions";
import type { Database } from "../db/client";
import { errorResponse, jsonResponse } from "../http";
import { createRateLimiter, type RateLimiter } from "../rate-limit";
import { findContentIdByNo } from "../services/progress";
import { listReplies, listRootComments, revealComment, type ListResult } from "../services/comments";

function toResponse(result: ListResult) {
  if (!result.ok) {
    return result.code === "INVALID_CURSOR"
      ? errorResponse(400, "INVALID_CURSOR")
      : errorResponse(404, "NOT_FOUND");
  }
  return jsonResponse({
    comments: result.comments,
    nextCursor: result.nextCursor,
    hasSavedProgress: result.hasSavedProgress,
  });
}

function parseQuery<T>(request: Request, schema: z.ZodType<T>): { data: T } | { error: Response } {
  const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (parsed.success) return { data: parsed.data };
  // Report which parameters failed, never their values.
  const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "(query)"))];
  return { error: errorResponse(400, "VALIDATION_FAILED", fields) };
}

export async function handleListComments(request: Request, db: Database, contentNo: string) {
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");
  const no = contentNoSchema.safeParse(contentNo);
  const contentId = no.success ? await findContentIdByNo(db, no.data) : null;
  if (!contentId) return errorResponse(404, "NOT_FOUND");

  const query = parseQuery(request, listCommentsQuerySchema);
  if ("error" in query) return query.error;
  return toResponse(await listRootComments(db, user.id, contentId, query.data));
}

export async function handleListReplies(request: Request, db: Database, commentId: string) {
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");
  const id = contentIdSchema.safeParse(commentId);
  if (!id.success) return errorResponse(404, "NOT_FOUND");

  const query = parseQuery(request, listRepliesQuerySchema);
  if ("error" in query) return query.error;
  return toResponse(await listReplies(db, user.id, id.data, query.data));
}

const revealLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });

export async function handleRevealComment(
  request: Request,
  db: Database,
  commentId: string,
  limiter: RateLimiter = revealLimiter,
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

  const id = contentIdSchema.safeParse(commentId);
  if (!id.success) return errorResponse(404, "NOT_FOUND");
  const result = await revealComment(db, user.id, id.data);
  if (!result.ok) {
    return result.code === "NOT_FOUND"
      ? errorResponse(404, "NOT_FOUND")
      : errorResponse(403, "PROGRESS_REQUIRED");
  }
  return result.status === "MODERATED"
    ? jsonResponse({ status: "MODERATED", id: result.id })
    : jsonResponse({ status: "REVEALED", comment: result.comment });
}
