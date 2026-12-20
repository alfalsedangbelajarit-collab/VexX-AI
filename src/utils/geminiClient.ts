import type {
  ChatMessage,
  GeminiModelOption,
  ResponseStyleId,
  ThinkingPreset,
} from '../types/vexx';
import { stripAttachmentPreviewForApi } from './chatHelpers';
import {
  parseRetryAfterMs,
  type ApiLimitInfo,
  type RetryNotice,
} from './rateLimit';
import {
  parseRateLimitHeaders,
  type RateLimitSnapshot,
} from './rateLimitHeaders';
import { SseFrameParser } from './sseParser';

type RateLimitObserver = (snapshot: RateLimitSnapshot) => void;
let rateLimitObserver: RateLimitObserver | null = null;

export function setRateLimitObserver(observer: RateLimitObserver | null): void {
  rateLimitObserver = observer;
}

function notifyRateLimitHeaders(res: Response): void {
  if (!rateLimitObserver) return;
  const parsed = parseRateLimitHeaders(res.headers);
  if (parsed) {
    rateLimitObserver(parsed);
  }
}

export function extractHttpRetryAfter(res: Response, bodyRetryAfter?: unknown): {
  retryAfterSeconds?: number;
  retryAt?: number;
} {
  if (typeof bodyRetryAfter === 'number' && Number.isFinite(bodyRetryAfter) && bodyRetryAfter > 0) {
    const secs = Math.ceil(bodyRetryAfter);
    return { retryAfterSeconds: secs, retryAt: Date.now() + secs * 1000 };
  }
  const header = res.headers.get('Retry-After') ?? res.headers.get('retry-after');
  const ms = parseRetryAfterMs(header);
  if (ms !== null && ms > 0) {
    const secs = Math.max(1, Math.ceil(ms / 1000));
    return { retryAfterSeconds: secs, retryAt: Date.now() + secs * 1000 };
  }
  return {};
}

// In-memory opaque session token (never persisted to localStorage or sessionStorage)
let inMemorySessionToken: string | null = null;

export function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (inMemorySessionToken) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }
  return headers;
}

export function captureSessionToken(data: unknown): void {
  if (
    data &&
    typeof data === 'object' &&
    'sessionToken' in data &&
    typeof (data as { sessionToken?: unknown }).sessionToken === 'string' &&
    (data as { sessionToken: string }).sessionToken
  ) {
    inMemorySessionToken = (data as { sessionToken: string }).sessionToken;
  }
}

export interface ServerHealthResponse {
  ok: boolean;
  configured: boolean;
  keySource?: 'user' | 'server' | 'none';
  maskedKey?: string | null;
  persistentStorageConfigured?: boolean;
  provider: string;
  defaultModel: string;
  freeMode?: boolean;
  models: GeminiModelOption[];
}

export interface ServerStatusResponse {
  ok: boolean;
  configured: boolean;
  keySource: 'user' | 'server' | 'none';
  maskedKey: string | null;
  keyUpdatedAt?: number | null;
  persistentStorageConfigured?: boolean;
  provider: string;
  freeMode: boolean;
  connectionState: 'untested' | 'connected' | 'failed';
  lastTestedAt: number | null;
  lastTestedModel: string | null;
  lastLatencyMs: number | null;
  lastError: {
    status: number;
    code: string;
    message: string;
    hint?: string;
    retryAfterSeconds?: number;
    retryAt?: number;
    limitKind?: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
    attempts?: number;
    maxAttempts?: number;
    at: number;
  } | null;
  quotaStatus: 'unknown' | 'available' | 'limited';
  limitInfo?: ApiLimitInfo | null;
}

export interface AvailableModelsResponse {
  models: GeminiModelOption[];
  defaultModel: string;
  freeMode: boolean;
  configured: boolean;
  keySource?: 'user' | 'server' | 'none';
  source: 'curated' | 'api';
  discoveredCount?: number;
  note?: string;
}

export interface TestConnectionResponse {
  connected: boolean;
  status?: number;
  keySource?: 'user' | 'server' | 'none';
  maskedKey?: string | null;
  model?: string;
  latencyMs?: number;
  reply?: string;
  code?: string;
  message?: string;
  hint?: string;
  lastTestedAt?: number;
  quotaStatus?: 'unknown' | 'available' | 'limited';
  limitInfo?: ApiLimitInfo | null;
  retryAfterSeconds?: number;
  retryAt?: number;
  limitKind?: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
  sessionToken?: string;
}

export interface SaveKeyResponse extends TestConnectionResponse {
  saved: boolean;
  persistentStorageConfigured?: boolean;
}

export async function ensureSession(): Promise<void> {
  try {
    const res = await fetch('/api/settings/session', {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      const data = await res.json();
      captureSessionToken(data);
    }
  } catch {
    // Non-fatal; subsequent mutation calls will also issue a session token
  }
}

export async function fetchServerHealth(): Promise<ServerHealthResponse> {
  const res = await fetch('/api/health', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: buildAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error('Tidak dapat menghubungi server VexX AI.');
  }
  const data = (await res.json()) as ServerHealthResponse;
  captureSessionToken(data);
  return data;
}

export async function fetchGeminiStatus(): Promise<ServerStatusResponse> {
  const res = await fetch('/api/settings/gemini-key/status', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: buildAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error('Tidak dapat memuat status Gemini API.');
  }
  const data = (await res.json()) as ServerStatusResponse;
  captureSessionToken(data);
  return data;
}

export async function fetchAvailableModels(): Promise<AvailableModelsResponse> {
  const res = await fetch('/api/gemini/models', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: buildAuthHeaders(),
  });
  notifyRateLimitHeaders(res);
  if (!res.ok) {
    throw new Error('Gagal memuat daftar model Gemini.');
  }
  return res.json() as Promise<AvailableModelsResponse>;
}

export async function saveGeminiKey(apiKey: string, model: string): Promise<SaveKeyResponse> {
  const res = await fetch('/api/settings/gemini-key', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ apiKey, model }),
  });
  notifyRateLimitHeaders(res);
  const data = (await res.json()) as SaveKeyResponse;
  captureSessionToken(data);
  const retryMeta = extractHttpRetryAfter(res, data.retryAfterSeconds);
  return {
    ...data,
    status: data.status ?? res.status,
    retryAfterSeconds: data.retryAfterSeconds ?? retryMeta.retryAfterSeconds,
    retryAt: data.retryAt ?? retryMeta.retryAt,
    saved: Boolean(res.ok && data.saved),
    connected: Boolean(res.ok && data.connected),
  };
}

export async function testGeminiConnection(model: string): Promise<TestConnectionResponse> {
  const res = await fetch('/api/settings/gemini-key/test', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ model }),
  });
  notifyRateLimitHeaders(res);
  const data = (await res.json()) as TestConnectionResponse;
  captureSessionToken(data);
  const retryMeta = extractHttpRetryAfter(res, data.retryAfterSeconds);
  return {
    ...data,
    status: data.status ?? res.status,
    retryAfterSeconds: data.retryAfterSeconds ?? retryMeta.retryAfterSeconds,
    retryAt: data.retryAt ?? retryMeta.retryAt,
    connected: Boolean(res.ok && data.connected),
  };
}

export async function deleteGeminiKey(): Promise<ServerStatusResponse & { removed: boolean }> {
  const res = await fetch('/api/settings/gemini-key', {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: buildAuthHeaders(),
  });
  notifyRateLimitHeaders(res);
  const data = (await res.json()) as ServerStatusResponse & { removed: boolean };
  captureSessionToken(data);
  return data;
}

export async function extractDocumentOnServer(
  name: string,
  base64Data: string
): Promise<{ text: string; kind: 'docx' | 'xlsx'; truncated?: boolean }> {
  const res = await fetch('/api/documents/extract', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ name, base64Data }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    text?: string;
    kind?: 'docx' | 'xlsx';
    truncated?: boolean;
    message?: string;
  };
  if (!res.ok || !data.ok || typeof data.text !== 'string') {
    throw new Error(data.message || `Gagal membaca dokumen (${res.status}).`);
  }
  return {
    text: data.text,
    kind: data.kind === 'xlsx' ? 'xlsx' : 'docx',
    truncated: data.truncated,
  };
}

export interface GenerateImageResponse {
  ok: boolean;
  status?: number;
  model?: string;
  aspectRatio?: string;
  quality?: string;
  mimeType?: string;
  imageDataUrl?: string;
  latencyMs?: number;
  code?: string;
  message?: string;
  hint?: string;
  retryAfterSeconds?: number;
  retryAt?: number;
  limitKind?: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
  attempts?: number;
  maxAttempts?: number;
}

export async function generateGeminiImage(params: {
  prompt: string;
  aspectRatio: string;
  model: string;
  quality?: string;
}): Promise<GenerateImageResponse> {
  const res = await fetch('/api/gemini/image/generate', {
    method: 'POST',
    credentials: 'same-origin',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  notifyRateLimitHeaders(res);
  const data = (await res.json().catch(() => ({}))) as GenerateImageResponse;
  const retryMeta = extractHttpRetryAfter(res, data.retryAfterSeconds);
  return {
    ...data,
    status: data.status ?? res.status,
    retryAfterSeconds: data.retryAfterSeconds ?? retryMeta.retryAfterSeconds,
    retryAt: data.retryAt ?? retryMeta.retryAt,
    ok: Boolean(res.ok && data.ok && data.imageDataUrl),
  };
}

export interface StreamErrorPayload {
  code: string;
  message: string;
  hint?: string;
  status?: number;
  retryAfterSeconds?: number;
  retryAt?: number;
  limitKind?: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
  attempts?: number;
  maxAttempts?: number;
}

export interface StreamChatOptions {
  model: string;
  messages: ChatMessage[];
  systemInstruction?: string;
  thinkingLevel?: ThinkingPreset;
  responseStyle?: ResponseStyleId;
  signal: AbortSignal;
  timeoutMs?: number;
  onDelta: (text: string) => void;
  onStatus?: (status: RetryNotice) => void;
  onError: (err: StreamErrorPayload) => void;
  onDone: (meta: { aborted: boolean; receivedText: boolean }) => void;
}

const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 45_000;

export async function streamGeminiChat({
  model,
  messages,
  systemInstruction,
  thinkingLevel,
  responseStyle,
  signal,
  timeoutMs = DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  onDelta,
  onStatus,
  onError,
  onDone,
}: StreamChatOptions): Promise<void> {
  const payloadMessages = messages
    .filter(
      (m) =>
        !m.error &&
        m.messageKind !== 'image' &&
        (m.content.trim().length > 0 || (m.attachments && m.attachments.length > 0))
    )
    .map((m) => ({
      role: m.role,
      content: m.content,
      attachments: m.role === 'user' ? stripAttachmentPreviewForApi(m.attachments) : undefined,
    }));

  // Combine user abort signal with an inactivity timeout so a stalled connection never hangs
  const requestController = new AbortController();
  let timedOut = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;

  const finishError = (err: StreamErrorPayload) => {
    if (settled) return;
    settled = true;
    if (idleTimer) clearTimeout(idleTimer);
    onError(err);
  };

  const finishDone = (aborted: boolean, receivedText: boolean) => {
    if (settled) return;
    settled = true;
    if (idleTimer) clearTimeout(idleTimer);
    onDone({ aborted, receivedText });
  };

  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOut = true;
      requestController.abort();
    }, timeoutMs);
  };

  const onUserAbort = () => {
    requestController.abort();
  };

  if (signal.aborted) {
    finishDone(true, false);
    return;
  }
  signal.addEventListener('abort', onUserAbort, { once: true });
  resetIdleTimer();

  let receivedText = false;
  let receivedError = false;
  let receivedDone = false;

  try {
    let res: Response;
    try {
      res = await fetch('/api/gemini/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          systemInstruction,
          thinkingLevel,
          responseStyle,
        }),
        signal: requestController.signal,
      });
    } catch (err) {
      if (signal.aborted) {
        finishDone(true, receivedText);
        return;
      }
      if (timedOut) {
        finishError({
          status: 504,
          code: 'TIMEOUT',
          message: 'Waktu tunggu koneksi ke server VexX AI habis.',
          hint: 'Periksa koneksi internet Anda lalu klik Coba lagi.',
        });
        return;
      }
      finishError({
        code: 'NETWORK_ERROR',
        message: 'Gagal terhubung ke server VexX AI.',
        hint: err instanceof Error ? err.message : 'Periksa koneksi internet Anda lalu coba lagi.',
      });
      return;
    }

    resetIdleTimer();
    notifyRateLimitHeaders(res);

    if (!res.ok) {
      try {
        const errJson = (await res.json()) as {
          code?: string;
          message?: string;
          hint?: string;
          status?: number;
          retryAfterSeconds?: number;
          retryAt?: number;
          limitKind?: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
          attempts?: number;
          maxAttempts?: number;
        };
        const retryMeta = extractHttpRetryAfter(res, errJson.retryAfterSeconds);
        finishError({
          status: errJson.status ?? res.status,
          code: errJson.code || `HTTP_${res.status}`,
          message: errJson.message || 'Permintaan tidak dapat diproses oleh server.',
          hint: errJson.hint,
          retryAfterSeconds: errJson.retryAfterSeconds ?? retryMeta.retryAfterSeconds,
          retryAt: errJson.retryAt ?? retryMeta.retryAt,
          limitKind: errJson.limitKind,
          attempts: errJson.attempts,
          maxAttempts: errJson.maxAttempts,
        });
      } catch {
        const retryMeta = extractHttpRetryAfter(res);
        finishError({
          status: res.status,
          code: `HTTP_${res.status}`,
          message: 'Terjadi kesalahan saat menghubungi layanan Gemini.',
          retryAfterSeconds: retryMeta.retryAfterSeconds,
          retryAt: retryMeta.retryAt,
        });
      }
      return;
    }

    if (!res.body) {
      finishError({
        code: 'EMPTY_STREAM',
        message: 'Respons streaming tidak tersedia dari server.',
        hint: 'Klik Coba lagi beberapa saat lagi.',
      });
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const parser = new SseFrameParser();

    const handleEvents = (events: ReturnType<SseFrameParser['push']>) => {
      for (const ev of events) {
        if (!ev.data) continue;
        if (ev.event === 'delta' && typeof ev.data.text === 'string' && ev.data.text.length > 0) {
          receivedText = true;
          onDelta(ev.data.text);
        } else if (ev.event === 'status' && ev.data.state === 'retrying') {
          onStatus?.({
            state: 'retrying',
            attempt: typeof ev.data.attempt === 'number' ? ev.data.attempt : 1,
            maxAttempts: typeof ev.data.maxAttempts === 'number' ? ev.data.maxAttempts : 2,
            waitMs: typeof ev.data.waitMs === 'number' ? ev.data.waitMs : 1000,
            retryAfterSeconds:
              typeof ev.data.retryAfterSeconds === 'number' ? ev.data.retryAfterSeconds : 1,
            reason: ev.data.reason === 'retry_after' ? 'retry_after' : 'exponential_backoff',
          });
        } else if (ev.event === 'error') {
          receivedError = true;
          const retryAfterSeconds =
            typeof ev.data.retryAfterSeconds === 'number' ? ev.data.retryAfterSeconds : undefined;
          const retryAt =
            typeof ev.data.retryAt === 'number'
              ? ev.data.retryAt
              : retryAfterSeconds
                ? Date.now() + retryAfterSeconds * 1000
                : undefined;
          const limitKindRaw = ev.data.limitKind;
          const limitKind =
            limitKindRaw === 'rate_limit' ||
            limitKindRaw === 'quota_exceeded' ||
            limitKindRaw === 'local_rate_limit'
              ? limitKindRaw
              : undefined;
          finishError({
            status: typeof ev.data.status === 'number' ? ev.data.status : undefined,
            code: typeof ev.data.code === 'string' ? ev.data.code : 'STREAM_ERROR',
            message:
              typeof ev.data.message === 'string'
                ? ev.data.message
                : 'Terjadi kesalahan saat menerima jawaban.',
            hint: typeof ev.data.hint === 'string' ? ev.data.hint : undefined,
            retryAfterSeconds,
            retryAt,
            limitKind,
            attempts: typeof ev.data.attempts === 'number' ? ev.data.attempts : undefined,
            maxAttempts: typeof ev.data.maxAttempts === 'number' ? ev.data.maxAttempts : undefined,
          });
        } else if (ev.event === 'done') {
          receivedDone = true;
        }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        resetIdleTimer();
        const text = decoder.decode(value, { stream: true });
        if (text) {
          handleEvents(parser.push(text));
        }
        if (receivedError || receivedDone) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
      const tail = decoder.decode();
      if (tail) handleEvents(parser.push(tail));
      handleEvents(parser.flush());
    } catch {
      if (signal.aborted) {
        finishDone(true, receivedText);
        return;
      }
      if (timedOut) {
        finishError({
          status: 504,
          code: 'TIMEOUT',
          message: 'Aliran respons Gemini melewati batas waktu tunggu.',
          hint: 'Klik Coba lagi atau pilih model Gemini 3.5 Flash Lite yang lebih ringan.',
        });
        return;
      }
      if (!receivedError) {
        receivedError = true;
        finishError({
          code: 'STREAM_INTERRUPTED',
          message: 'Aliran respons terputus di tengah jalan.',
          hint: 'Klik Coba lagi untuk mengulang jawaban.',
        });
        return;
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // Ignore if already locked/released
      }
    }

    if (receivedError) return;
    if (signal.aborted) {
      finishDone(true, receivedText);
      return;
    }
    if (timedOut) {
      finishError({
        status: 504,
        code: 'TIMEOUT',
        message: 'Aliran respons Gemini melewati batas waktu tunggu.',
        hint: 'Klik Coba lagi beberapa saat lagi.',
      });
      return;
    }
    if (!receivedText) {
      finishError({
        status: 502,
        code: 'EMPTY_RESPONSE',
        message: 'Tidak ada jawaban teks yang diterima dari Gemini.',
        hint: 'Klik Coba lagi atau periksa status koneksi di API Key Center.',
      });
      return;
    }
    finishDone(false, receivedText);
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    signal.removeEventListener('abort', onUserAbort);
  }
}

export interface GeminiTtsResponse {
  ok: true;
  audioBase64: string;
  mimeType: string;
  voice: string;
  language: string;
  model: string;
}

export interface GeminiTtsError {
  ok: false;
  status: number;
  code: string;
  message: string;
  hint?: string;
}

export async function synthesizeGeminiTts(params: {
  text: string;
  voice?: string;
  language?: string;
  signal?: AbortSignal;
}): Promise<GeminiTtsResponse | GeminiTtsError> {
  try {
    const res = await fetch('/api/gemini/tts', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        text: params.text,
        voice: params.voice,
        language: params.language,
      }),
      signal: params.signal,
    });
    notifyRateLimitHeaders(res);
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data || data.ok !== true || typeof data.audioBase64 !== 'string') {
      return {
        ok: false,
        status: res.status || 500,
        code: typeof data?.code === 'string' ? data.code : 'TTS_FAILED',
        message:
          typeof data?.message === 'string'
            ? data.message
            : 'Gagal menghasilkan suara melalui Gemini TTS.',
        hint: typeof data?.hint === 'string' ? data.hint : undefined,
      };
    }
    return {
      ok: true,
      audioBase64: data.audioBase64,
      mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'audio/wav',
      voice: typeof data.voice === 'string' ? data.voice : params.voice || 'Kore',
      language: typeof data.language === 'string' ? data.language : params.language || 'id-ID',
      model: typeof data.model === 'string' ? data.model : 'gemini-3.8-flash-lite-tts',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, status: 499, code: 'ABORTED', message: 'Pemutaran suara dibatalkan.' };
    }
    return {
      ok: false,
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Tidak dapat menghubungi layanan Gemini TTS.',
    };
  }
}

