export type LimitKind = 'none' | 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';

export const DEFAULT_MAX_RETRY_ATTEMPTS = 2; // max 2 retries = up to 3 total attempts
export const DEFAULT_BASE_BACKOFF_MS = 1_000;
export const DEFAULT_MAX_BACKOFF_MS = 15_000;
export const DEFAULT_MAX_HONORED_RETRY_AFTER_MS = 15_000;

export interface BackoffDecision {
  shouldRetry: boolean;
  delayMs: number;
  reason: 'retry_after' | 'exponential_backoff' | 'retry_after_too_long' | 'max_attempts';
}

export interface RetryNotice {
  state: 'retrying';
  attempt: number;
  maxAttempts: number;
  waitMs: number;
  retryAfterSeconds: number;
  reason: 'retry_after' | 'exponential_backoff';
}

export interface ApiLimitInfo {
  kind: Exclude<LimitKind, 'none'>;
  retryAfterSeconds: number | null;
  retryAt: number | null;
  attempts?: number;
  maxAttempts?: number;
  at: number;
}

/**
 * Parse a Retry-After header value (delta seconds or HTTP-date) or inline
 * Google RPC retry delay text (e.g. "Please retry in 12.4s" / "retryDelay": "7s")
 * into milliseconds. Returns null when no valid delay is found.
 */
export function parseRetryAfterMs(raw: unknown, nowMs = Date.now()): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.ceil(raw * 1000);
  }
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Plain numeric seconds (e.g. "5" or "2.5")
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const secs = Number(trimmed);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.ceil(secs * 1000);
    }
  }

  // Google RPC Duration string (e.g. "12s" or "4.2s")
  const rpcDuration = trimmed.match(/^(\d+(?:\.\d+)?)\s*s$/i);
  if (rpcDuration) {
    const secs = Number(rpcDuration[1]);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.ceil(secs * 1000);
    }
  }

  // HTTP-date (e.g. "Wed, 21 Oct 2026 07:28:00 GMT")
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate) && trimmed.includes(',')) {
    return Math.max(0, parsedDate - nowMs);
  }

  // Embedded message phrases (e.g. "Please retry in 12.4s" / "retry after 8 seconds" / "retryDelay":"7s")
  const messageMatch =
    trimmed.match(/retry\s*(?:in|after)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds|detik)\b/i) ??
    trimmed.match(/"?retryDelay"?\s*[:=]\s*"?(\d+(?:\.\d+)?)s"?/i);
  if (messageMatch) {
    const secs = Number(messageMatch[1]);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.ceil(secs * 1000);
    }
  }

  return null;
}

function readHeaderCaseInsensitive(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const maybeGetter = headers as { get?: (key: string) => unknown };
  if (typeof maybeGetter.get === 'function') {
    const val = maybeGetter.get(name) ?? maybeGetter.get(name.toLowerCase());
    return typeof val === 'string' ? val : null;
  }
  const record = headers as Record<string, unknown>;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === target) {
      if (typeof v === 'string') return v;
      if (Array.isArray(v) && typeof v[0] === 'string') return v[0];
    }
  }
  return null;
}

/**
 * Extract Retry-After delay (in ms) from SDK error objects, fetch Responses,
 * Google RPC errorDetails, or error messages.
 */
export function extractRetryAfterMsFromError(err: unknown, nowMs = Date.now()): number | null {
  if (!err || typeof err !== 'object') {
    return parseRetryAfterMs(String(err ?? ''), nowMs);
  }

  const obj = err as {
    retryAfterMs?: unknown;
    retryAfterSeconds?: unknown;
    headers?: unknown;
    response?: { headers?: unknown };
    errorDetails?: Array<{ retryDelay?: unknown }>;
    details?: Array<{ retryDelay?: unknown }>;
    message?: unknown;
  };

  if (typeof obj.retryAfterMs === 'number' && Number.isFinite(obj.retryAfterMs) && obj.retryAfterMs >= 0) {
    return Math.ceil(obj.retryAfterMs);
  }
  if (typeof obj.retryAfterSeconds === 'number' && Number.isFinite(obj.retryAfterSeconds) && obj.retryAfterSeconds >= 0) {
    return Math.ceil(obj.retryAfterSeconds * 1000);
  }

  const headerVal =
    readHeaderCaseInsensitive(obj.headers, 'retry-after') ??
    readHeaderCaseInsensitive(obj.response?.headers, 'retry-after');
  const fromHeader = parseRetryAfterMs(headerVal, nowMs);
  if (fromHeader !== null) return fromHeader;

  const detailsList = Array.isArray(obj.errorDetails)
    ? obj.errorDetails
    : Array.isArray(obj.details)
      ? obj.details
      : [];
  for (const detail of detailsList) {
    const fromDetail = parseRetryAfterMs(detail?.retryDelay, nowMs);
    if (fromDetail !== null) return fromDetail;
  }

  return parseRetryAfterMs(typeof obj.message === 'string' ? obj.message : '', nowMs);
}

/**
 * Classify whether an error is a local rate limit, transient upstream rate limit,
 * explicit quota exhaustion, or a non-limit error (400/401/403/404/500/timeout/etc.).
 * Never misclassifies unrelated errors as quota exhaustion.
 */
export function classifyLimitKind(err: unknown): LimitKind {
  if (err === null || err === undefined) return 'none';

  const obj = typeof err === 'object' ? (err as { status?: unknown; statusCode?: unknown; code?: unknown; message?: unknown }) : null;
  const statusRaw = obj?.status ?? obj?.statusCode;
  const codeRaw = obj?.code;
  const codeStr = typeof codeRaw === 'string' ? codeRaw.trim().toUpperCase() : '';
  const messageStr =
    err instanceof Error
      ? err.message
      : typeof obj?.message === 'string'
        ? obj.message
        : String(err);
  const lower = messageStr.toLowerCase();

  // Explicit non-limit HTTP statuses take precedence unless body explicitly says RESOURCE_EXHAUSTED
  const numericStatus =
    typeof statusRaw === 'number'
      ? statusRaw
      : typeof codeRaw === 'number'
        ? codeRaw
        : null;

  if (codeStr === 'LOCAL_RATE_LIMIT') {
    return 'local_rate_limit';
  }

  const hasExplicitResourceExhausted =
    codeStr === 'RESOURCE_EXHAUSTED' ||
    lower.includes('resource_exhausted');
  const hasExplicitQuotaPhrase =
    lower.includes('exceeded your current quota') ||
    lower.includes('quota exceeded') ||
    lower.includes('billing quota') ||
    lower.includes('daily limit') ||
    lower.includes('limit: 0') ||
    lower.includes('per day');
  const hasExplicitRatePhrase =
    codeStr === 'RATE_LIMIT' ||
    codeStr === 'TOO_MANY_REQUESTS' ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('requests per minute');

  if (
    numericStatus === 400 ||
    numericStatus === 401 ||
    numericStatus === 403 ||
    numericStatus === 404 ||
    numericStatus === 413 ||
    numericStatus === 422
  ) {
    if (!hasExplicitResourceExhausted && !hasExplicitQuotaPhrase) {
      return 'none';
    }
  }

  if (numericStatus === 429 || hasExplicitResourceExhausted || hasExplicitQuotaPhrase || hasExplicitRatePhrase) {
    if (hasExplicitQuotaPhrase) return 'quota_exceeded';
    return 'rate_limit';
  }

  return 'none';
}

export function isRateLimitError(err: unknown): boolean {
  return classifyLimitKind(err) !== 'none';
}

/**
 * Compute bounded exponential backoff decision respecting Retry-After when available.
 * Refuses to retry beyond maxRetries or when Retry-After exceeds maxHonoredRetryAfterMs.
 */
export function computeBackoffDelayMs(
  attemptIndex: number,
  retryAfterMs: number | null,
  options?: {
    maxRetries?: number;
    baseMs?: number;
    maxBackoffMs?: number;
    maxHonoredRetryAfterMs?: number;
    jitterRatio?: number;
    randomFn?: () => number;
  }
): BackoffDecision {
  const maxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRY_ATTEMPTS;
  const baseMs = options?.baseMs ?? DEFAULT_BASE_BACKOFF_MS;
  const maxBackoffMs = options?.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
  const maxHonoredRetryAfterMs = options?.maxHonoredRetryAfterMs ?? DEFAULT_MAX_HONORED_RETRY_AFTER_MS;
  const jitterRatio = options?.jitterRatio ?? 0.15;
  const randomFn = options?.randomFn ?? Math.random;

  if (attemptIndex < 0 || attemptIndex >= maxRetries) {
    return { shouldRetry: false, delayMs: 0, reason: 'max_attempts' };
  }

  if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
    if (retryAfterMs > maxHonoredRetryAfterMs) {
      return {
        shouldRetry: false,
        delayMs: Math.ceil(retryAfterMs),
        reason: 'retry_after_too_long',
      };
    }
    return {
      shouldRetry: true,
      delayMs: Math.max(250, Math.ceil(retryAfterMs)),
      reason: 'retry_after',
    };
  }

  const rawExp = Math.min(maxBackoffMs, baseMs * Math.pow(2, attemptIndex));
  const jitterSpan = rawExp * Math.max(0, Math.min(0.5, jitterRatio));
  const jitterOffset = jitterSpan > 0 ? Math.floor(randomFn() * jitterSpan) : 0;
  return {
    shouldRetry: true,
    delayMs: Math.min(maxBackoffMs, Math.round(rawExp + jitterOffset)),
    reason: 'exponential_backoff',
  };
}

/**
 * Format wait duration cleanly in natural Indonesian.
 */
export function formatRetryWaitIndonesian(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  if (safe <= 0) return 'sebentar lagi';
  if (safe < 60) return `${safe} detik`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem > 0 ? `${mins} menit ${rem} detik` : `${mins} menit`;
}

/**
 * Sleep for `ms`, aborting cleanly if `signal` fires.
 * Returns true if wait completed, false if aborted.
 */
export function waitWithAbort(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (ms <= 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function buildFriendlyRateLimitMessage(
  kind: Exclude<LimitKind, 'none'>,
  retryAfterSeconds: number | null,
  attempts?: number,
  maxAttempts?: number
): { message: string; hint: string } {
  const waitText = retryAfterSeconds ? formatRetryWaitIndonesian(retryAfterSeconds) : null;
  const attemptNote =
    attempts && maxAttempts && attempts > 1
      ? ` Percobaan otomatis telah dihentikan setelah ${attempts}/${maxAttempts} kali agar kuota tetap aman.`
      : '';

  if (kind === 'local_rate_limit') {
    return {
      message: 'Permintaan terlalu cepat dalam waktu singkat (429).',
      hint: `${waitText ? `Tunggu ${waitText} sebelum mengirim lagi.` : 'Tunggu beberapa detik sebelum mengirim lagi.'} API Key dan model Anda tidak diubah otomatis.`,
    };
  }

  if (kind === 'quota_exceeded') {
    return {
      message: 'Kuota penggunaan Gemini API saat ini telah habis (429 / RESOURCE_EXHAUSTED).',
      hint: `${waitText ? `Server menyarankan menunggu sekitar ${waitText}. ` : ''}Periksa kuota atau status billing di Google AI Studio. VexX AI tidak mengganti API Key maupun model Anda secara otomatis.${attemptNote}`,
    };
  }

  return {
    message: 'Batas kecepatan permintaan Gemini API sementara tercapai (429 / RESOURCE_EXHAUSTED).',
    hint: `${waitText ? `Silakan coba lagi setelah ${waitText}.` : 'Silakan tunggu beberapa detik lalu coba lagi.'} VexX AI tidak mengganti API Key maupun model Anda secara otomatis.${attemptNote}`,
  };
}
