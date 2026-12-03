import type { Database } from "../db/client";
import { devLoginSchema } from "@/lib/schemas";
import { errorResponse, jsonResponse, parseJsonBody } from "../http";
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

// Development-only login. It 404s in production so the route does not exist
// there, and the guard is repeated in code in case the check above is changed.
export async function handleDevLogin(
  request: Request,
  db: Database,
): Promise<Response> {
  if (!isDevMockAllowed()) return errorResponse(404, "NOT_FOUND");
  assertDevMockAllowed();
  if (!isSameOrigin(request)) return errorResponse(403, "AUTH_CSRF_REJECTED");

  const body = await parseJsonBody(request, devLoginSchema);
  if ("error" in body) return body.error;
  const input = body.data;

  const { user } = await createUserWithIdentity(db, {
    issuer: DEV_ISSUER,
    subject: `dev:${input.nickname.toLowerCase()}`,
    provider: "dev",
    nickname: input.nickname,
    preferredLanguage: input.preferredLanguage,
  });
  if (user.status !== "ACTIVE") return errorResponse(403, "AUTH_ACCOUNT_INACTIVE");

  const session = await createSession(db, user.id);
  const response = jsonResponse({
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
