// Minimal in-process fixed-window limiter. Enough for a single instance; a
// shared store would be needed if the app runs on several servers.
export interface RateLimiter {
  consume(key: string, now?: number): { allowed: boolean; retryAfterSeconds: number };
}

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
}): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();

  return {
    consume(key, now = Date.now()) {
      // Drop expired windows so the map cannot grow without bound.
      if (windows.size > 10_000) {
        for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
      }
      let w = windows.get(key);
      if (!w || w.resetAt <= now) {
        w = { count: 0, resetAt: now + options.windowMs };
        windows.set(key, w);
      }
      w.count += 1;
      return {
        allowed: w.count <= options.limit,
        retryAfterSeconds: Math.max(1, Math.ceil((w.resetAt - now) / 1000)),
      };
    },
  };
}
