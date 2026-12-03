const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// State-changing requests must come from our own origin. Requests without an
// Origin header are rejected rather than trusted.
export function isSameOrigin(request: Request): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
