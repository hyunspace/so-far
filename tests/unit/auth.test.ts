import { SignJWT, generateKeyPair, exportJWK } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { isSameOrigin } from "@/server/auth/csrf";
import { assertDevMockAllowed, getAppEnv, isDevMockAllowed } from "@/server/auth/env";
import {
  SESSION_COOKIE,
  clearedSessionCookie,
  readSessionToken,
  sessionCookie,
} from "@/server/auth/sessions";
import { verifyAccessToken } from "@/server/auth/tokens";

describe("app environment (fail closed)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("treats an unknown APP_ENV value as production", () => {
    for (const raw of ["", "prod", "Development", "staging", "PRODUCTION"]) {
      expect(getAppEnv(raw)).toBe("production");
    }
  });
  it("treats a missing APP_ENV as production", () => {
    vi.stubEnv("APP_ENV", undefined);
    expect(process.env.APP_ENV).toBeUndefined();
    expect(getAppEnv()).toBe("production");
    expect(isDevMockAllowed()).toBe(false);
    expect(() => assertDevMockAllowed()).toThrow();
  });
  it("allows dev mocks only for explicit development and test", () => {
    expect(isDevMockAllowed(getAppEnv("development"))).toBe(true);
    expect(isDevMockAllowed(getAppEnv("test"))).toBe(true);
    expect(isDevMockAllowed(getAppEnv("production"))).toBe(false);
  });
  it("throws when a dev mock is used in production", () => {
    expect(() => assertDevMockAllowed("production")).toThrow();
    expect(() => assertDevMockAllowed("development")).not.toThrow();
  });
});

describe("isSameOrigin (CSRF)", () => {
  const url = "https://sofar.example/api/v1/auth/logout";
  const post = (origin?: string) =>
    new Request(url, { method: "POST", headers: origin ? { origin } : {} });

  it("accepts a same-origin POST", () => {
    expect(isSameOrigin(post("https://sofar.example"))).toBe(true);
  });
  it("rejects cross-origin, missing and malformed Origin on POST", () => {
    expect(isSameOrigin(post("https://evil.example"))).toBe(false);
    expect(isSameOrigin(post("http://sofar.example"))).toBe(false);
    expect(isSameOrigin(post(undefined))).toBe(false);
    expect(isSameOrigin(post("not a url"))).toBe(false);
  });
  it("does not require Origin for safe methods", () => {
    expect(isSameOrigin(new Request(url, { method: "GET" }))).toBe(true);
  });
});

describe("session cookie", () => {
  const expires = new Date("2027-01-01T00:00:00Z");
  it("is HttpOnly and SameSite=Lax, and Secure when requested", () => {
    const dev = sessionCookie("tok", expires, false);
    expect(dev).toContain("HttpOnly");
    expect(dev).toContain("SameSite=Lax");
    expect(dev).not.toContain("Secure");
    expect(sessionCookie("tok", expires, true)).toContain("Secure");
    expect(clearedSessionCookie(true)).toContain("Max-Age=0");
  });
  it("reads the token from a Cookie header", () => {
    const req = (cookie: string) => new Request("http://x", { headers: { cookie } });
    expect(readSessionToken(req(`a=1; ${SESSION_COOKIE}=abc; b=2`))).toBe("abc");
    expect(readSessionToken(req("a=1"))).toBeNull();
    expect(readSessionToken(new Request("http://x"))).toBeNull();
    expect(readSessionToken(req(`${SESSION_COOKIE}=`))).toBeNull();
  });
});

describe("verifyAccessToken", () => {
  const config = { issuer: "https://issuer.example/pool", clientId: "client-1" };
  const now = new Date("2026-12-03T00:00:00Z");
  const iat = Math.floor(now.getTime() / 1000);
  let privateKey: CryptoKey;
  let publicKey: CryptoKey;
  let otherPrivateKey: CryptoKey;

  beforeAll(async () => {
    ({ privateKey, publicKey } = await generateKeyPair("RS256"));
    ({ privateKey: otherPrivateKey } = await generateKeyPair("RS256"));
  });

  const sign = (
    claims: Record<string, unknown> = {},
    { key = privateKey, issuer = config.issuer, exp = iat + 3600 } = {},
  ) =>
    new SignJWT({ token_use: "access", client_id: config.clientId, ...claims })
      .setProtectedHeader({ alg: "RS256" })
      .setSubject("user-sub-1")
      .setIssuer(issuer)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(key);

  it("accepts a valid access token and returns issuer and subject", async () => {
    const result = await verifyAccessToken(await sign(), config, publicKey, now);
    expect(result).toEqual({ ok: true, issuer: config.issuer, subject: "user-sub-1" });
  });

  it("rejects a token signed with another key", async () => {
    const token = await sign({}, { key: otherPrivateKey });
    expect(await verifyAccessToken(token, config, publicKey, now)).toEqual({
      ok: false,
      code: "AUTH_TOKEN_INVALID",
    });
  });

  it("rejects an expired token with a distinct code", async () => {
    const token = await sign({}, { exp: iat - 10 });
    expect(await verifyAccessToken(token, config, publicKey, now)).toEqual({
      ok: false,
      code: "AUTH_TOKEN_EXPIRED",
    });
  });

  it("rejects the wrong issuer and the wrong client", async () => {
    const wrongIssuer = await sign({}, { issuer: "https://evil.example" });
    expect((await verifyAccessToken(wrongIssuer, config, publicKey, now)).ok).toBe(false);
    const wrongClient = await sign({ client_id: "other-client" });
    expect((await verifyAccessToken(wrongClient, config, publicKey, now)).ok).toBe(false);
  });

  it("rejects an ID token presented as an access token", async () => {
    const idToken = await sign({ token_use: "id" });
    expect((await verifyAccessToken(idToken, config, publicKey, now)).ok).toBe(false);
    const noUse = await sign({ token_use: undefined });
    expect((await verifyAccessToken(noUse, config, publicKey, now)).ok).toBe(false);
  });

  it("rejects an unsigned (alg none) token", async () => {
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const token = `${enc({ alg: "none", typ: "JWT" })}.${enc({
      iss: config.issuer,
      sub: "attacker",
      token_use: "access",
      client_id: config.clientId,
      exp: iat + 3600,
    })}.`;
    expect((await verifyAccessToken(token, config, publicKey, now)).ok).toBe(false);
  });

  it("rejects an HS256 token forged with the public key as the secret", async () => {
    const secret = new TextEncoder().encode(JSON.stringify(await exportJWK(publicKey)));
    const forged = await new SignJWT({ token_use: "access", client_id: config.clientId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("attacker")
      .setIssuer(config.issuer)
      .setExpirationTime(iat + 3600)
      .sign(secret);
    expect((await verifyAccessToken(forged, config, publicKey, now)).ok).toBe(false);
  });

  it("rejects garbage input", async () => {
    expect((await verifyAccessToken("not-a-jwt", config, publicKey, now)).ok).toBe(false);
    expect((await verifyAccessToken("", config, publicKey, now)).ok).toBe(false);
  });
});
