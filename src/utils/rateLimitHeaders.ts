export interface RateLimitSnapshot {
  limit: number;
  remaining: number;
  resetAt: number | null; // epoch ms
  updatedAt: number;
}

/**
 * Parse standard X-RateLimit-* headers returned by server.ts.
 * Returns null if required Limit/Remaining headers are absent or invalid.
 */
export function parseRateLimitHeaders(
  headers: Pick<Headers, 'get'>,
  now = Date.now()
): RateLimitSnapshot | null {
  const limitRaw = headers.get('X-RateLimit-Limit') ?? headers.get('x-ratelimit-limit');
  const remainingRaw = headers.get('X-RateLimit-Remaining') ?? headers.get('x-ratelimit-remaining');
  if (limitRaw === null || remainingRaw === null) return null;

  const limit = Number.parseInt(limitRaw, 10);
  const remaining = Number.parseInt(remainingRaw, 10);
  if (!Number.isFinite(limit) || limit <= 0) return null;
  if (!Number.isFinite(remaining) || remaining < 0) return null;

  const resetRaw = headers.get('X-RateLimit-Reset') ?? headers.get('x-ratelimit-reset');
  let resetAt: number | null = null;
  if (resetRaw !== null) {
    const parsedReset = Number.parseInt(resetRaw, 10);
    if (Number.isFinite(parsedReset) && parsedReset > 0) {
      // Server emits epoch seconds; convert to milliseconds if value looks like seconds
      resetAt = parsedReset < 10_000_000_000 ? parsedReset * 1000 : parsedReset;
    }
  }

  return {
    limit,
    remaining: Math.min(remaining, limit),
    resetAt,
    updatedAt: now,
  };
}

export function formatRateLimitResetSeconds(resetAt: number | null, now = Date.now()): number {
  if (!resetAt || !Number.isFinite(resetAt)) return 0;
  return Math.max(0, Math.ceil((resetAt - now) / 1000));
}
