import type { Database } from "../db/client";
import { errorResponse } from "../http";
import { isSameOrigin } from "./csrf";
import { assertDevMockAllowed, isDevMockAllowed } from "./env";
import {
  clearedSessionCookie,
  createSession,
  readSessionToken,
  revokeSession,
  sessionCookie,
} from "./sessions";
import { createUserWithIdentity } from "./users";

const DEV_ISSUER = "dev-mock";

function parseDevLogin(body: unknown) {
  const b = body as { nickname?: unknown; preferredLanguage?: unknown } | null;
  const nickname = typeof b?.nickname === "string" ? b.nickname.trim() : "";
  if (nickname.length === 0 || nickname.length > 50) return null;
  const preferredLanguage = b?.preferredLanguage === "en" ? "en" : "ko";
  return { nickname, preferredLanguage } as const;
}

// Development-only login. It 404s in production so the route does not exist
// there, and the guard is repeated in code in case the check above is changed.
export async function handleDevLogin(
  request: Request,
  db: Database,
): Promise<Response> {
  if (!isDevMockAllowed()) return errorResponse(404, "NOT_FOUND");
  assertDevMockAllowed();
  if (!isSameOrigin(request)) return errorResponse(403, "AUTH_CSRF_REJECTED");

  const input = parseDevLogin(await request.json().catch(() => null));
  if (!input) return errorResponse(400, "VALIDATION_FAILED");

  const { user } = await createUserWithIdentity(db, {
    issuer: DEV_ISSUER,
    subject: `dev:${input.nickname.toLowerCase()}`,
    provider: "dev",
    nickname: input.nickname,
    preferredLanguage: input.preferredLanguage,
  });
  if (user.status !== "ACTIVE") return errorResponse(403, "AUTH_ACCOUNT_INACTIVE");

  const session = await createSession(db, user.id);
  const response = Response.json({
    user: {
      id: user.id,
      nickname: user.nickname,
      preferredLanguage: user.preferredLanguage,
    },
  });
  response.headers.append(
    "Set-Cookie",
    sessionCookie(session.token, session.expiresAt),
  );
  return response;
}

export async function handleLogout(
  request: Request,
  db: Database,
): Promise<Response> {
  if (!isSameOrigin(request)) return errorResponse(403, "AUTH_CSRF_REJECTED");
  const token = readSessionToken(request);
  if (token) await revokeSession(db, token);
  const response = new Response(null, { status: 204 });
  response.headers.append("Set-Cookie", clearedSessionCookie());
  return response;
}
