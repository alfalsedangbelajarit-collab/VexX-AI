import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFriendlyRateLimitMessage,
  classifyLimitKind,
  computeBackoffDelayMs,
  DEFAULT_MAX_RETRY_ATTEMPTS,
  extractRetryAfterMsFromError,
  formatRetryWaitIndonesian,
  isRateLimitError,
  parseRetryAfterMs,
  waitWithAbort,
} from './rateLimit';

test('parseRetryAfterMs handles numeric seconds, decimals, RPC durations, HTTP-dates, and inline text', () => {
  const now = Date.UTC(2026, 11, 20, 10, 0, 0);
  assert.equal(parseRetryAfterMs(5, now), 5000);
  assert.equal(parseRetryAfterMs('3', now), 3000);
  assert.equal(parseRetryAfterMs('2.4', now), 2400);
  assert.equal(parseRetryAfterMs('12s', now), 12000);
  assert.equal(parseRetryAfterMs('4.2 s', now), 4200);
  assert.equal(parseRetryAfterMs('Sun, 20 Dec 2026 10:00:08 GMT', now), 8000);
  assert.equal(parseRetryAfterMs('Please retry in 7.5s.', now), 7500);
  assert.equal(parseRetryAfterMs('"retryDelay": "9s"', now), 9000);
  assert.equal(parseRetryAfterMs('Retry after 11 seconds', now), 11000);
  assert.equal(parseRetryAfterMs('', now), null);
  assert.equal(parseRetryAfterMs('not a delay', now), null);
});

test('extractRetryAfterMsFromError prioritizes explicit fields, headers, RPC details, then message text', () => {
  const now = Date.UTC(2026, 11, 20, 10, 0, 0);

  assert.equal(extractRetryAfterMsFromError({ retryAfterMs: 3200 }, now), 3200);
  assert.equal(extractRetryAfterMsFromError({ retryAfterSeconds: 6 }, now), 6000);
  assert.equal(
    extractRetryAfterMsFromError({ headers: new Headers({ 'Retry-After': '4' }) }, now),
    4000
  );
  assert.equal(
    extractRetryAfterMsFromError({ response: { headers: { 'retry-after': '10' } } }, now),
    10000
  );
  assert.equal(
    extractRetryAfterMsFromError({ errorDetails: [{ retryDelay: '7s' }] }, now),
    7000
  );
  assert.equal(
    extractRetryAfterMsFromError(new Error('RESOURCE_EXHAUSTED. Please retry in 5.2s.'), now),
    5200
  );
  assert.equal(extractRetryAfterMsFromError(new Error('Unknown error'), now), null);
});

test('classifyLimitKind detects 429/RESOURCE_EXHAUSTED/quota/local limits and never misclassifies other errors', () => {
  assert.equal(classifyLimitKind({ status: 429 }), 'rate_limit');
  assert.equal(classifyLimitKind({ code: 'RESOURCE_EXHAUSTED' }), 'rate_limit');
  assert.equal(
    classifyLimitKind({ status: 429, message: 'RESOURCE_EXHAUSTED: You exceeded your current quota' }),
    'quota_exceeded'
  );
  assert.equal(classifyLimitKind({ status: 429, code: 'LOCAL_RATE_LIMIT' }), 'local_rate_limit');
  assert.equal(isRateLimitError({ status: 429 }), true);

  // Non-429 errors must NOT be classified as rate limit / quota exhaustion
  for (const status of [400, 401, 403, 404, 413, 422, 500, 503, 504]) {
    assert.equal(classifyLimitKind({ status, message: `HTTP ${status} failure` }), 'none');
    assert.equal(isRateLimitError({ status, message: `HTTP ${status} failure` }), false);
  }
  assert.equal(classifyLimitKind({ code: 'SAFETY', message: 'Blocked by safety filters' }), 'none');
  assert.equal(classifyLimitKind({ code: 'EMPTY_RESPONSE', message: 'No text returned' }), 'none');
  assert.equal(classifyLimitKind({ status: 400, message: 'Invalid rate limit field in JSON' }), 'none');
});

test('computeBackoffDelayMs enforces exponential growth, Retry-After honor/cap, and strict max retries', () => {
  // Deterministic exponential backoff without jitter
  const first = computeBackoffDelayMs(0, null, { baseMs: 1000, maxBackoffMs: 10000, jitterRatio: 0 });
  const second = computeBackoffDelayMs(1, null, { baseMs: 1000, maxBackoffMs: 10000, jitterRatio: 0 });
  assert.deepEqual(first, { shouldRetry: true, delayMs: 1000, reason: 'exponential_backoff' });
  assert.deepEqual(second, { shouldRetry: true, delayMs: 2000, reason: 'exponential_backoff' });

  // Hard stop at DEFAULT_MAX_RETRY_ATTEMPTS
  const stopped = computeBackoffDelayMs(DEFAULT_MAX_RETRY_ATTEMPTS, null);
  assert.deepEqual(stopped, { shouldRetry: false, delayMs: 0, reason: 'max_attempts' });

  // Honors short Retry-After
  const honored = computeBackoffDelayMs(0, 6000, { maxHonoredRetryAfterMs: 15000 });
  assert.deepEqual(honored, { shouldRetry: true, delayMs: 6000, reason: 'retry_after' });

  // Refuses excessively long Retry-After instead of stalling request
  const tooLong = computeBackoffDelayMs(0, 45000, { maxHonoredRetryAfterMs: 15000 });
  assert.deepEqual(tooLong, { shouldRetry: false, delayMs: 45000, reason: 'retry_after_too_long' });

  // Caps exponential backoff at maxBackoffMs
  const capped = computeBackoffDelayMs(3, null, {
    maxRetries: 5,
    baseMs: 2000,
    maxBackoffMs: 8000,
    jitterRatio: 0,
  });
  assert.deepEqual(capped, { shouldRetry: true, delayMs: 8000, reason: 'exponential_backoff' });
});

test('formatRetryWaitIndonesian formats seconds and minutes naturally', () => {
  assert.equal(formatRetryWaitIndonesian(0), 'sebentar lagi');
  assert.equal(formatRetryWaitIndonesian(7), '7 detik');
  assert.equal(formatRetryWaitIndonesian(60), '1 menit');
  assert.equal(formatRetryWaitIndonesian(75), '1 menit 15 detik');
});

test('waitWithAbort cancels immediately when aborted', async () => {
  const controller = new AbortController();
  const startedAt = Date.now();
  const promise = waitWithAbort(5000, controller.signal);
  setTimeout(() => controller.abort(), 15);
  const completed = await promise;
  const elapsed = Date.now() - startedAt;
  assert.equal(completed, false);
  assert.ok(elapsed < 500, `Expected immediate abort, took ${elapsed}ms`);

  const ok = await waitWithAbort(5);
  assert.equal(ok, true);
});

test('buildFriendlyRateLimitMessage produces clear Indonesian copy and states key/model are unchanged', () => {
  const localMsg = buildFriendlyRateLimitMessage('local_rate_limit', 12);
  assert.ok(localMsg.message.includes('429'));
  assert.ok(localMsg.hint.includes('12 detik'));
  assert.ok(localMsg.hint.includes('tidak diubah otomatis'));

  const quotaMsg = buildFriendlyRateLimitMessage('quota_exceeded', 65, 3, 3);
  assert.ok(quotaMsg.message.includes('RESOURCE_EXHAUSTED'));
  assert.ok(quotaMsg.hint.includes('1 menit 5 detik'));
  assert.ok(quotaMsg.hint.includes('3/3'));
  assert.ok(quotaMsg.hint.includes('tidak mengganti API Key'));

  const rateMsg = buildFriendlyRateLimitMessage('rate_limit', 4, 2, 3);
  assert.ok(rateMsg.message.includes('429'));
  assert.ok(rateMsg.hint.includes('4 detik'));
  assert.ok(rateMsg.hint.includes('2/3'));
});
