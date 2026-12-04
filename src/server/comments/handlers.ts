import type { z } from "zod";
import { contentIdSchema, contentNoSchema, listCommentsQuerySchema, listRepliesQuerySchema } from "@/lib/schemas";
import { getCurrentUser } from "../auth/sessions";
import type { Database } from "../db/client";
import { errorResponse, jsonResponse } from "../http";
import { findContentIdByNo } from "../services/progress";
import { listReplies, listRootComments, type ListResult } from "../services/comments";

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
