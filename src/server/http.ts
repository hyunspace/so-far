import type { z } from "zod";

// Developer-facing diagnostics. The UI localizes by `code`, never by message.
const MESSAGES: Record<string, string> = {
  NOT_FOUND: "Resource not found",
  VALIDATION_FAILED: "Request validation failed",
  AUTH_REQUIRED: "Authentication required",
  AUTH_CSRF_REJECTED: "Cross-origin request rejected",
  AUTH_ACCOUNT_INACTIVE: "Account is not active",
  RATE_LIMITED: "Too many requests",
  CATALOG_ITEM_NOT_FOUND: "Catalog item not found",
  CATALOG_ITEM_INVALID: "Catalog item is missing required data",
  WORK_NOT_FOUND: "Work not found",
  EDITION_NOT_FOUND: "Edition not found for this work",
  PROGRESS_INVALID_PERCENT: "Percent must be an integer from 0 to 100",
  PROGRESS_INVALID_PAGE: "Page must be an integer from 0 to the total page count",
  PROGRESS_PAGE_MODE_UNAVAILABLE: "This edition has no known page count; use percent",
  PROGRESS_REQUIRED: "Save a bookmark before revealing spoilers",
  INVALID_CURSOR: "Cursor is invalid or belongs to another list",
  CATALOG_UNAVAILABLE: "Book search is temporarily unavailable",
};

export function errorResponse(
  status: number,
  code: string,
  fields?: string[],
  extraHeaders?: Record<string, string>,
): Response {
  return Response.json(
    { error: { code, message: MESSAGES[code] ?? code, ...(fields && { fields }) } },
    {
      status,
      headers: { "Cache-Control": "private, no-store", ...extraHeaders },
    },
  );
}

// Responses are per-user, so they must never be stored by shared caches.
export function jsonResponse(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ data: T } | { error: Response }> {
  const raw: unknown = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { data: parsed.data };
  // Report which fields failed, never the submitted values.
  const fields = [...new Set(parsed.error.issues.map((i) => i.path.join(".") || "(body)"))];
  return { error: errorResponse(400, "VALIDATION_FAILED", fields) };
}
