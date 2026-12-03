export type AppEnv = "development" | "test" | "production";

// Fails closed: anything other than an explicit development/test value,
// including a missing APP_ENV, is treated as production.
export function getAppEnv(raw: string | undefined = process.env.APP_ENV): AppEnv {
  return raw === "development" || raw === "test" ? raw : "production";
}

export function isDevMockAllowed(env: AppEnv = getAppEnv()): boolean {
  return env !== "production";
}

export function assertDevMockAllowed(env: AppEnv = getAppEnv()): void {
  if (!isDevMockAllowed(env)) {
    throw new Error("Development mock authentication is disabled in production");
  }
}
