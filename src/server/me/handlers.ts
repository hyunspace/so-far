import { eq } from "drizzle-orm";
import { updateProfileSchema } from "@/lib/schemas";
import { isSameOrigin } from "../auth/csrf";
import { getCurrentUser } from "../auth/sessions";
import type { User } from "../auth/users";
import type { Database } from "../db/client";
import { users } from "../db/schema";
import { errorResponse, jsonResponse, parseJsonBody } from "../http";

// Mirrors i18n/config.ts; kept literal so server code does not import UI config.
const LOCALE_COOKIE = "NEXT_LOCALE";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

// Only fields the owner may see. Status and internal ids stay server-side.
function toProfile(user: User) {
  return {
    id: user.id,
    nickname: user.nickname,
    preferredLanguage: user.preferredLanguage,
    profileImageUrl: user.profileImageUrl,
  };
}

export async function handleGetMe(request: Request, db: Database) {
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");
  return jsonResponse({ user: toProfile(user) });
}

export async function handlePatchMe(request: Request, db: Database) {
  if (!isSameOrigin(request)) return errorResponse(403, "AUTH_CSRF_REJECTED");
  const user = await getCurrentUser(db, request);
  if (!user) return errorResponse(401, "AUTH_REQUIRED");

  const body = await parseJsonBody(request, updateProfileSchema);
  if ("error" in body) return body.error;

  // The target row always comes from the session, never from the request.
  const [updated] = await db
    .update(users)
    .set(body.data)
    .where(eq(users.id, user.id))
    .returning();

  const response = jsonResponse({ user: toProfile(updated!) });
  if (body.data.preferredLanguage) {
    // Keep the UI language in step with the saved preference.
    response.headers.append(
      "Set-Cookie",
      `${LOCALE_COOKIE}=${body.data.preferredLanguage}; Path=/; SameSite=Lax; Max-Age=${ONE_YEAR_SECONDS}`,
    );
  }
  return response;
}
