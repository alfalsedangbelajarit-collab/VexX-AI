import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRateLimitResetSeconds,
  parseRateLimitHeaders,
} from './rateLimitHeaders';

function makeHeaders(map: Record<string, string>) {
  const lower = new Map<string, string>();
  for (const [k, v] of Object.entries(map)) lower.set(k.toLowerCase(), v);
  return {
    get(name: string) {
      return lower.get(name.toLowerCase()) ?? null;
    },
  };
}

test('parseRateLimitHeaders parses X-RateLimit-* headers and converts epoch seconds to ms', () => {
  const now = 1_700_000_000_000;
  const parsed = parseRateLimitHeaders(
    makeHeaders({
      'X-RateLimit-Limit': '15',
      'X-RateLimit-Remaining': '12',
      'X-RateLimit-Reset': '1700000060',
    }),
    now
  );

  assert.ok(parsed);
  assert.equal(parsed.limit, 15);
  assert.equal(parsed.remaining, 12);
  assert.equal(parsed.resetAt, 1_700_000_060_000);
  assert.equal(parsed.updatedAt, now);
  assert.equal(formatRateLimitResetSeconds(parsed.resetAt, now), 60);
});

test('parseRateLimitHeaders handles lowercase headers and clamps remaining to limit', () => {
  const parsed = parseRateLimitHeaders(
    makeHeaders({
      'x-ratelimit-limit': '10',
      'x-ratelimit-remaining': '99',
    })
  );
  assert.ok(parsed);
  assert.equal(parsed.limit, 10);
  assert.equal(parsed.remaining, 10);
  assert.equal(parsed.resetAt, null);
});

test('parseRateLimitHeaders returns null when headers are missing or invalid', () => {
  assert.equal(parseRateLimitHeaders(makeHeaders({})), null);
  assert.equal(
    parseRateLimitHeaders(makeHeaders({ 'X-RateLimit-Limit': '0', 'X-RateLimit-Remaining': '0' })),
    null
  );
  assert.equal(
    parseRateLimitHeaders(makeHeaders({ 'X-RateLimit-Limit': 'abc', 'X-RateLimit-Remaining': '3' })),
    null
  );
  assert.equal(formatRateLimitResetSeconds(null), 0);
  assert.equal(formatRateLimitResetSeconds(100, 5000), 0);
});
