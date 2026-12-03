import { errors, jwtVerify } from "jose";

type VerifyKey = Parameters<typeof jwtVerify>[1];

export interface TokenConfig {
  issuer: string;
  clientId: string;
}

export type TokenResult =
  | { ok: true; issuer: string; subject: string }
  | { ok: false; code: "AUTH_TOKEN_INVALID" | "AUTH_TOKEN_EXPIRED" };

// Verifies a Cognito-style access token: signature, issuer, expiry,
// token_use and client_id. An ID token must never pass as an access token.
// `key` is a public key or a JWKS getter, injected so tests can sign locally.
export async function verifyAccessToken(
  token: string,
  config: TokenConfig,
  key: VerifyKey,
  now: Date = new Date(),
): Promise<TokenResult> {
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: config.issuer,
      algorithms: ["RS256"],
      currentDate: now,
    });
    if (
      payload.token_use !== "access" ||
      payload.client_id !== config.clientId ||
      typeof payload.sub !== "string" ||
      payload.sub.length === 0
    ) {
      return { ok: false, code: "AUTH_TOKEN_INVALID" };
    }
    return { ok: true, issuer: config.issuer, subject: payload.sub };
  } catch (error) {
    return {
      ok: false,
      code:
        error instanceof errors.JWTExpired
          ? "AUTH_TOKEN_EXPIRED"
          : "AUTH_TOKEN_INVALID",
    };
  }
}
