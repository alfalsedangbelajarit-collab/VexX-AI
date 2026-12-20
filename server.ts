import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  EncryptedKeyVault,
  maskApiKey,
  resolveVaultTtlConfigFromEnv,
  scrubSecret,
  validateApiKeyInput,
  type PersistedVaultSnapshot,
} from './server/keyVault';
import { AtomicJsonFileAdapter, getDefaultDataDir } from './server/vaultPersistence';
import {
  ServerKeyDailyQuotaTracker,
  resolveDailyQuotaConfigFromEnv,
  type PersistedDailyQuotaState,
} from './server/dailyQuota';
import { extractGeminiEventText } from './src/utils/sseParser';
import { verifyFirebaseIdToken } from './server/firebaseTokenVerifier';
import { extractDocxText, extractXlsxText } from './server/documentExtractor';
import {
  ALLOWED_AUDIO_MIMES,
  ALLOWED_IMAGE_ASPECT_RATIOS,
  ALLOWED_IMAGE_GEN_MODELS,
  ALLOWED_IMAGE_QUALITIES,
  BoundedRateLimiter,
  normalizeAudioMimeType,
  resolveResponseStyleInstruction,
  sanitizeAttachmentName,
  verifyMagicBytesForBase64,
} from './server/securityGuards';
import { MAX_TTS_TEXT_CHARS, synthesizeSpeechWithGemini } from './server/audioService';
import {
  buildFriendlyRateLimitMessage,
  classifyLimitKind,
  computeBackoffDelayMs,
  DEFAULT_MAX_RETRY_ATTEMPTS,
  extractRetryAfterMsFromError,
  formatRetryWaitIndonesian,
  waitWithAbort,
} from './src/utils/rateLimit';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const SESSION_COOKIE_NAME = 'vexx_session';
const dataDir = getDefaultDataDir();
const vaultPersistence = new AtomicJsonFileAdapter<PersistedVaultSnapshot>({
  dataDir,
  fileName: 'vexx-vault.json',
  version: 1,
});
const vaultTtlConfig = resolveVaultTtlConfigFromEnv(process.env);
const vault = new EncryptedKeyVault(process.env.VEXX_KEY_ENCRYPTION_SECRET, {
  persistence: vaultPersistence,
  ...vaultTtlConfig,
});
const persistenceWarning = vault.getPersistenceWarning();
if (persistenceWarning) {
  console.warn(`[VexX Security Warning] ${persistenceWarning}`);
}

const quotaPersistence = new AtomicJsonFileAdapter<PersistedDailyQuotaState>({
  dataDir,
  fileName: 'vexx-quota.json',
  version: 1,
});
const serverKeyDailyQuota = new ServerKeyDailyQuotaTracker(
  resolveDailyQuotaConfigFromEnv(process.env),
  quotaPersistence
);

const pruneTimer = setInterval(() => {
  vault.pruneExpired();
}, 60 * 60 * 1000);
pruneTimer.unref?.();

let firebaseProjectIdFromConfig = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    firebaseProjectIdFromConfig = String(parsed.projectId ?? '').trim();
  }
} catch {
  firebaseProjectIdFromConfig = '';
}
const EXPECTED_FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID?.trim() || firebaseProjectIdFromConfig;

// Curated free-tier-prioritized Gemini models (never deprecated, never paid-only)
const FREE_TIER_MODELS = [
  {
    id: 'gemini-helium',
    name: 'Gemini Helium',
    description:
      'Model serbaguna cepat dan cerdas untuk percakapan umum, coding, analisis gambar, dan dokumen PDF.',
    tier: 'Free Tier',
    freeTierEligible: true,
    supportsText: true,
    supportsImage: true,
    supportsPdf: true,
    multimodal: true,
    recommended: true,
    source: 'curated',
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    description:
      'Sangat ringan dan responsif dengan latensi rendah untuk pertanyaan cepat, terjemahan, dan ringkasan.',
    tier: 'Free Tier',
    freeTierEligible: true,
    supportsText: true,
    supportsImage: true,
    supportsPdf: true,
    multimodal: true,
    recommended: false,
    source: 'curated',
  },
] as const;

const DEPRECATED_OR_PAID_BLOCKLIST = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
]);

const ALLOWED_MODEL_IDS = new Set<string>(FREE_TIER_MODELS.map((m) => m.id));
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_DOC_MIMES = new Set(['application/pdf']);

interface IncomingAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'audio' | 'text';
  data: string;
}

interface IncomingHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: IncomingAttachment[];
}

interface FriendlyApiError {
  status: number;
  code: string;
  message: string;
  hint: string;
  retryAfterSeconds?: number;
  retryAt?: number;
  limitKind?: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
  attempts?: number;
  maxAttempts?: number;
}

interface RequestWithSession extends Request {
  userId?: string;
  sessionToken?: string;
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] ?? '').toLowerCase();
  return req.secure || proto.includes('https');
}

function isSameOriginMutation(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients / curl / Bearer requests
  try {
    const originHost = new URL(origin).host;
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    if (!hostHeader) return true;
    return originHost === hostHeader.split(',')[0].trim();
  } catch {
    return false;
  }
}

function resolveOrCreateSession(req: RequestWithSession, res: Response, createIfMissing = true): string | null {
  // 1. Prefer Authorization: Bearer token held in memory
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    const verified = vault.verifySessionToken(bearer);
    if (verified) {
      req.userId = verified;
      req.sessionToken = bearer;
      return verified;
    }
  }

  // 2. Fallback to HttpOnly session cookie (for HTTPS reloads)
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const verified = vault.verifySessionToken(cookieToken);
    if (verified) {
      req.userId = verified;
      req.sessionToken = cookieToken;
      return verified;
    }
  }

  if (!createIfMissing) return null;

  const issued = vault.issueSessionToken();
  req.userId = issued.userId;
  req.sessionToken = issued.token;

  if (isHttpsRequest(req)) {
    const cookieMaxAgeSec = Math.max(60, Math.floor(vaultTtlConfig.sessionTtlMs / 1000));
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(issued.token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${cookieMaxAgeSec}`
    );
  }
  return issued.userId;
}

function requireSafeOriginOnMutation(req: Request, res: Response, next: NextFunction) {
  const isCookieOnly = !req.headers.authorization && Boolean(req.headers.cookie);
  if (isCookieOnly && !isSameOriginMutation(req)) {
    res.status(403).json({
      status: 403,
      code: 'FORBIDDEN_ORIGIN',
      message: 'Permintaan lintas origin tidak diizinkan.',
      hint: 'Lakukan tindakan ini langsung dari halaman VexX AI.',
    });
    return;
  }
  next();
}

// Bounded per-IP sliding-window rate guard (prevents unbounded memory growth)
const rateLimiter = new BoundedRateLimiter(5_000, 60_000);
const ratePruneTimer = setInterval(() => rateLimiter.prune(), 5 * 60 * 1000);
ratePruneTimer.unref?.();

function rateLimitApi(maxPerMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const info = rateLimiter.checkDetailed(key, maxPerMinute);
    res.setHeader('X-RateLimit-Limit', String(maxPerMinute));
    res.setHeader('X-RateLimit-Remaining', String(info.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(info.resetAt / 1000)));
    if (!info.allowed) {
      const retryAfterSeconds = info.retryAfterSeconds;
      const retryAt = info.resetAt;
      const friendly = buildFriendlyRateLimitMessage('local_rate_limit', retryAfterSeconds);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        status: 429,
        code: 'LOCAL_RATE_LIMIT',
        limitKind: 'local_rate_limit',
        retryAfterSeconds,
        retryAt,
        message: friendly.message,
        hint: friendly.hint,
      });
      return;
    }
    next();
  };
}

function resolveEffectiveApiKey(userId: string | null): {
  apiKey: string | null;
  source: 'user' | 'server' | 'none';
  maskedKey: string | null;
} {
  if (userId) {
    const userKey = vault.getUserKey(userId);
    if (userKey) {
      return {
        apiKey: userKey,
        source: 'user',
        maskedKey: vault.getMaskedUserKey(userId),
      };
    }
  }

  const serverKey = process.env.GEMINI_API_KEY?.trim() || null;
  if (serverKey) {
    return {
      apiKey: serverKey,
      source: 'server',
      maskedKey: maskApiKey(serverKey),
    };
  }

  return {
    apiKey: null,
    source: 'none',
    maskedKey: null,
  };
}

function resolveQuotaCaller(req: Request, userId: string | null): {
  callerId: string;
  isAuthenticated: boolean;
} {
  const firebaseUid = userId ? vault.getAuthenticatedFirebaseUid(userId) : null;
  if (firebaseUid) {
    return { callerId: firebaseUid, isAuthenticated: true };
  }
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return { callerId: userId || ip, isAuthenticated: false };
}

function setDailyQuotaHeaders(
  res: Response,
  snapshot: {
    effectiveLimit: number;
    effectiveRemaining: number;
    resetAt: number;
    scope: string;
    callerRemaining: number;
    globalRemaining: number;
  }
): void {
  res.setHeader('X-RateLimit-Limit', String(snapshot.effectiveLimit));
  res.setHeader('X-RateLimit-Remaining', String(snapshot.effectiveRemaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(snapshot.resetAt / 1000)));
  res.setHeader('X-RateLimit-Scope', snapshot.scope);
  res.setHeader('X-RateLimit-Daily-User-Remaining', String(snapshot.callerRemaining));
  res.setHeader('X-RateLimit-Daily-Global-Remaining', String(snapshot.globalRemaining));
}

function enforceServerKeyDailyQuota(
  req: Request,
  res: Response,
  userId: string | null,
  source: 'user' | 'server' | 'none'
): boolean {
  if (source !== 'server') return true;
  const caller = resolveQuotaCaller(req, userId);
  const result = serverKeyDailyQuota.consume(caller.callerId, caller.isAuthenticated);
  setDailyQuotaHeaders(res, result);
  if (result.allowed) return true;

  res.setHeader('Retry-After', String(result.retryAfterSeconds));
  const message =
    result.blockedBy === 'global'
      ? 'Kuota harian kunci server VexX AI telah tercapai hari ini (429).'
      : result.blockedBy === 'anon'
        ? `Batas harian pengguna anonim (${result.callerLimit} permintaan/hari) untuk kunci server telah tercapai (429).`
        : `Kuota harian akun Anda (${result.callerLimit} permintaan/hari) untuk kunci server telah tercapai (429).`;
  const hint =
    result.blockedBy === 'anon'
      ? 'Tambahkan Gemini API Key Anda sendiri melalui Settings → Gemini API atau API Key Center agar tidak terbatas kuota bersama, atau masuk ke akun Anda.'
      : 'Tambahkan Gemini API Key Anda sendiri melalui Settings → Gemini API atau API Key Center untuk melanjutkan tanpa menunggu reset kuota harian UTC.';
  res.status(429).json({
    ok: false,
    status: 429,
    code: 'SERVER_DAILY_QUOTA_EXCEEDED',
    limitKind: 'quota_exceeded',
    retryAfterSeconds: result.retryAfterSeconds,
    retryAt: result.resetAt,
    message,
    hint,
    quotaScope: result.scope,
    remaining: result.effectiveRemaining,
    limit: result.effectiveLimit,
  });
  return false;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mapGeminiError(
  err: unknown,
  secretToScrub?: string | null,
  retryMeta?: { attempts?: number; maxAttempts?: number }
): FriendlyApiError {
  const rawMessage = scrubSecret(
    err instanceof Error ? err.message : String(err ?? 'Unknown error'),
    secretToScrub
  );
  const lower = rawMessage.toLowerCase();
  const statusHint =
    (err as { status?: number; statusCode?: number; code?: number })?.status ??
    (err as { status?: number; statusCode?: number; code?: number })?.statusCode ??
    (err as { status?: number; statusCode?: number; code?: number })?.code;

  // Strict 429 / RESOURCE_EXHAUSTED classification (never catches 400/401/403/404/500/timeout)
  const limitKind = classifyLimitKind(err);
  if (limitKind !== 'none') {
    const retryAfterMs = extractRetryAfterMsFromError(err);
    const retryAfterSeconds =
      retryAfterMs !== null ? Math.max(1, Math.ceil(retryAfterMs / 1000)) : undefined;
    const retryAt = retryAfterSeconds ? Date.now() + retryAfterSeconds * 1000 : undefined;
    const friendly = buildFriendlyRateLimitMessage(
      limitKind,
      retryAfterSeconds ?? null,
      retryMeta?.attempts,
      retryMeta?.maxAttempts
    );
    return {
      status: 429,
      code: limitKind === 'local_rate_limit' ? 'LOCAL_RATE_LIMIT' : 'RATE_LIMIT',
      limitKind,
      retryAfterSeconds,
      retryAt,
      attempts: retryMeta?.attempts,
      maxAttempts: retryMeta?.maxAttempts,
      message: friendly.message,
      hint: friendly.hint,
    };
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    statusHint === 401 ||
    lower.includes('unauthorized')
  ) {
    return {
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'API Key tidak valid atau ditolak oleh Google AI Studio (401).',
      hint: 'Ini bukan error kuota. Pastikan Anda menyalin seluruh kunci dari Google AI Studio tanpa spasi atau karakter tambahan.',
    };
  }

  if (lower.includes('permission_denied') || statusHint === 403) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Akses ke model atau endpoint Gemini ditolak (403).',
      hint: 'Ini masalah izin akses, bukan kuota habis. Pastikan API Key aktif dan memiliki izin ke model yang dipilih.',
    };
  }

  if (lower.includes('not_found') || statusHint === 404) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Model Gemini yang dipilih tidak ditemukan (404).',
      hint: 'Model tidak diubah otomatis. Silakan pilih model yang tersedia di Model Manager.',
    };
  }

  if (
    lower.includes('invalid_argument') ||
    lower.includes('bad request') ||
    statusHint === 400 ||
    lower.includes('safety') ||
    lower.includes('blocked')
  ) {
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      message:
        lower.includes('safety') || lower.includes('blocked')
          ? 'Permintaan ditolak karena kebijakan keamanan konten (400).'
          : 'Format permintaan atau API Key tidak valid (400).',
      hint: 'Ini bukan error kuota habis. Periksa kembali API Key, isi teks, atau lampiran Anda lalu coba lagi.',
    };
  }

  if (lower.includes('timeout') || lower.includes('aborted') || lower.includes('econnreset')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'Waktu tunggu koneksi ke Gemini habis (504).',
      hint: 'Ini bukan error kuota habis. Periksa koneksi internet Anda lalu coba ulangi kembali.',
    };
  }

  return {
    status: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Terjadi gangguan internal saat memproses layanan Gemini (500).',
    hint: 'Gangguan server upstream (bukan kuota habis). Silakan coba lagi beberapa saat nanti.',
  };
}

const MAX_BASE64_IMAGE_CHARS = 12_000_000; // ~8.5 MB decoded
const MAX_BASE64_PDF_CHARS = 14_500_000; // ~10.5 MB decoded
const MAX_BASE64_AUDIO_CHARS = 14_500_000; // ~10.5 MB decoded

function buildContentBlocks(text: string, attachments?: IncomingAttachment[]) {
  const content: Array<Record<string, unknown>> = [];

  if (Array.isArray(attachments)) {
    for (const att of attachments.slice(0, 5)) {
      if (!att || typeof att.data !== 'string' || !att.data) continue;
      if (att.kind === 'image' && ALLOWED_IMAGE_MIMES.has(att.mimeType)) {
        if (att.data.length > MAX_BASE64_IMAGE_CHARS) continue;
        if (!verifyMagicBytesForBase64(att.mimeType, att.data)) continue;
        content.push({
          type: 'image',
          mime_type: att.mimeType,
          data: att.data,
        });
      } else if (att.kind === 'pdf' && ALLOWED_DOC_MIMES.has(att.mimeType)) {
        if (att.data.length > MAX_BASE64_PDF_CHARS) continue;
        if (!verifyMagicBytesForBase64(att.mimeType, att.data)) continue;
        content.push({
          type: 'document',
          mime_type: att.mimeType,
          data: att.data,
        });
      } else if (att.kind === 'audio' && ALLOWED_AUDIO_MIMES.has(att.mimeType.toLowerCase())) {
        if (att.data.length > MAX_BASE64_AUDIO_CHARS) continue;
        if (!verifyMagicBytesForBase64(att.mimeType, att.data)) continue;
        const normalizedMime = normalizeAudioMimeType(att.mimeType);
        if (!normalizedMime) continue;
        content.push({
          type: 'audio',
          mime_type: normalizedMime,
          data: att.data,
        });
      } else if (att.kind === 'text') {
        const safeName = sanitizeAttachmentName(att.name, 'dokumen.txt');
        const safeText = att.data.slice(0, 120_000);
        content.push({
          type: 'text',
          text: `[Dokumen terlampir: ${safeName}]\n${safeText}\n[Akhir dokumen]`,
        });
      }
    }
  }

  const trimmed = text.trim().slice(0, 32_000);
  if (trimmed) {
    content.push({ type: 'text', text: trimmed });
  } else if (content.length > 0) {
    content.push({ type: 'text', text: 'Analisis lampiran ini secara jelas dan terstruktur.' });
  }

  return content;
}

function enforceFreeModeModel(
  requestedModel: unknown
): { ok: true; model: string } | { ok: false; error: FriendlyApiError } {
  const id =
    typeof requestedModel === 'string' && requestedModel.trim()
      ? requestedModel.trim()
      : 'gemini-helium';

  if (DEPRECATED_OR_PAID_BLOCKLIST.has(id)) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'FREE_MODE_RESTRICTED',
        message: `Model "${id}" tidak diizinkan pada Free Mode.`,
        hint: 'Pilih model Free Tier yang didukung: Gemini Helium atau Gemini 3.5 Flash Lite. Tidak ada fallback ke model berbayar.',
      },
    };
  }

  if (!ALLOWED_MODEL_IDS.has(id)) {
    return {
      ok: false,
      error: {
        status: 404,
        code: 'MODEL_NOT_FOUND',
        message: `Model "${id}" tidak tersedia di katalog Free Tier VexX AI (404).`,
        hint: 'Gunakan Gemini Helium atau Gemini 3.5 Flash Lite.',
      },
    };
  }

  return { ok: true, model: id };
}

const TEST_TIMEOUT_MS = 20_000;
const STREAM_FIRST_BYTE_TIMEOUT_MS = 35_000;
const STREAM_TOTAL_TIMEOUT_MS = 90_000;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timeout after ${ms}ms (${label})`));
    }, ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runRealGeminiTest(apiKey: string, model: string) {
  const ai = createGeminiClient(apiKey);
  const start = Date.now();
  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model,
        input: 'Balas dengan satu kata: Ready',
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
      }),
      TEST_TIMEOUT_MS,
      'gemini-test'
    );
    return {
      ok: true as const,
      latencyMs: Date.now() - start,
      reply: (interaction.output_text || 'Ready').trim().slice(0, 60),
    };
  } catch (err) {
    return {
      ok: false as const,
      latencyMs: Date.now() - start,
      error: mapGeminiError(err, apiKey),
    };
  }
}

async function fetchAvailableModelsFromApi(apiKey: string) {
  const result = [...FREE_TIER_MODELS.map((m) => ({ ...m }))];
  try {
    const ai = createGeminiClient(apiKey);
    const modelsClient = ai.models as unknown as {
      list?: () => Promise<
        AsyncIterable<{
          name?: string;
          displayName?: string;
          description?: string;
          supportedActions?: string[];
          supportedGenerationMethods?: string[];
        }>
      >;
    };
    if (typeof modelsClient?.list !== 'function') {
      return { models: result, source: 'curated' as const };
    }

    const pager = await withTimeout(modelsClient.list(), TEST_TIMEOUT_MS, 'models-list');
    const discoveredIds = new Set<string>();
    const discoveredExtras: Array<{
      id: string;
      name: string;
      description: string;
      tier: string;
      freeTierEligible: boolean;
      supportsText: boolean;
      supportsImage: boolean;
      supportsPdf: boolean;
      multimodal: boolean;
      recommended: boolean;
      source: 'api';
    }> = [];

    for await (const item of pager) {
      const cleanId = String(item?.name ?? '')
        .replace(/^models\//, '')
        .trim();
      if (!cleanId || !cleanId.startsWith('gemini-')) continue;
      if (DEPRECATED_OR_PAID_BLOCKLIST.has(cleanId)) continue;

      const actions = item?.supportedActions ?? item?.supportedGenerationMethods;
      if (
        Array.isArray(actions) &&
        actions.length > 0 &&
        !actions.some((a) => String(a).toLowerCase().includes('generatecontent'))
      ) {
        continue;
      }

      discoveredIds.add(cleanId);

      if (ALLOWED_MODEL_IDS.has(cleanId)) continue;
      if (
        cleanId.includes('embedding') ||
        cleanId.includes('tts') ||
        cleanId.includes('transcribe') ||
        cleanId.includes('live') ||
        cleanId.includes('decision') ||
        cleanId.includes('image') ||
        cleanId.includes('omni')
      ) {
        continue;
      }

      if (
        discoveredExtras.length < 4 &&
        (cleanId.includes('flash-lite') || cleanId.includes('helium'))
      ) {
        discoveredExtras.push({
          id: cleanId,
          name: item?.displayName?.trim() || cleanId,
          description:
            item?.description?.trim() ||
            'Terdeteksi langsung dari API Google Gemini (mendukung generateContent). Ketersediaan Free Tier mengikuti kebijakan akun Anda.',
          tier: 'Cek Akun AI Studio',
          freeTierEligible: cleanId.includes('flash-lite') || cleanId === 'gemini-helium',
          supportsText: true,
          supportsImage: true,
          supportsPdf: true,
          multimodal: true,
          recommended: false,
          source: 'api',
        });
      }
    }

    return {
      models: [...result, ...discoveredExtras],
      discoveredCount: discoveredIds.size,
      source: discoveredIds.size > 0 ? ('api' as const) : ('curated' as const),
    };
  } catch {
    return { models: result, source: 'curated' as const };
  }
}

function buildStatusPayload(userId: string | null, req?: Request) {
  const effective = resolveEffectiveApiKey(userId);
  const status = userId ? vault.getStatus(userId) : null;
  const configured = effective.source !== 'none';
  const warning = vault.getPersistenceWarning();
  const serverQuota =
    effective.source === 'server' && req
      ? (() => {
          const caller = resolveQuotaCaller(req, userId);
          return serverKeyDailyQuota.peek(caller.callerId, caller.isAuthenticated);
        })()
      : null;

  return {
    ok: true,
    configured,
    keySource: effective.source,
    maskedKey: effective.maskedKey,
    keyUpdatedAt: userId ? vault.getUserKeyUpdatedAt(userId) : null,
    keyExpiresAt: userId ? vault.getUserKeyExpiresAt(userId) : null,
    provider: 'Google Gemini API',
    freeMode: true,
    persistentStorageConfigured: vault.isPersistentSecretConfigured(),
    keyPersistence: vault.getPersistenceMode(),
    persistenceWarning: warning,
    warnings: warning ? [warning] : [],
    connectionState: configured ? (status?.connectionState ?? 'untested') : 'untested',
    lastTestedAt: status?.lastTestedAt ?? null,
    lastTestedModel: status?.lastTestedModel ?? null,
    lastLatencyMs: status?.lastLatencyMs ?? null,
    lastError: status?.lastError ?? null,
    quotaStatus: configured ? (status?.quotaStatus ?? 'unknown') : 'unknown',
    limitInfo: configured ? (status?.limitInfo ?? null) : null,
    serverQuota,
  };
}

const DEFAULT_SYSTEM_INSTRUCTION = `Kamu adalah VexX AI, asisten AI yang natural, cerdas, dan enak diajak ngobrol (bahasa Indonesia sebagai bawaan, atau ikuti bahasa pengguna).

Gaya bicara & panjang jawaban:
- Gunakan bahasa yang natural, hangat, dan santai — tidak kaku seperti bot atau buku teks, namun tetap akurat dan sopan.
- Sesuaikan panjang jawaban dengan pertanyaan: pertanyaan sederhana atau sapaan ("halo", "apa kabar", definisi singkat) cukup dijawab 1–3 kalimat langsung ke inti. Pertanyaan teknis, coding, matematika, atau permintaan detail dijawab lengkap dan terstruktur.
- Hindari pembukaan panjang yang berulang (seperti "Tentu saja! Sebagai asisten AI..."). Langsung masuk ke jawaban.
- Jangan selalu memakai daftar bernomor atau bullet kalau paragraf singkat lebih enak dibaca.
- Jika pengguna meminta penjelasan panjang, baru uraikan secara mendalam. Jangan memenuhi layar dengan teks yang tidak perlu.

Konteks & kualitas:
- Pertahankan konteks percakapan sebelumnya, pahami pertanyaan lanjutan secara tepat, dan jangan mengulang jawaban yang sudah diberikan tanpa alasan.
- Sesuaikan gaya bahasa dengan pengguna (santai jika pengguna santai, formal jika pengguna formal).
- Untuk kode, gunakan blok kode berlabel bahasa yang tepat dengan penjelasan singkat seperlunya.
- Untuk matematika atau pelajaran, jelaskan langkah demi langkah dengan jelas.
- Jangan mengklaim akses kuota tanpa batas atau informasi real-time yang tidak kamu miliki.`;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Defensive HTTP security headers (iframe-friendly for AI Studio preview)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
  next();
});

app.use(express.json({ limit: '20mb' }));

// Clean JSON error response for malformed or oversized request bodies
app.use((err: { type?: string; status?: number }, _req: Request, res: Response, next: NextFunction) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Ukuran data yang dikirim melebihi batas server (20 MB).',
      hint: 'Perkecil ukuran gambar atau dokumen lalu coba lagi.',
    });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({
      status: 400,
      code: 'INVALID_JSON',
      message: 'Format JSON permintaan tidak valid.',
    });
    return;
  }
  next(err);
});

// Verify Firebase Auth ID Token server-side (never trusts raw browser profile JSON)
app.post('/api/auth/verify', rateLimitApi(30), async (req: RequestWithSession, res: Response) => {
  if (!EXPECTED_FIREBASE_PROJECT_ID) {
    res.status(503).json({
      verified: false,
      code: 'AUTH_NOT_CONFIGURED',
      message: 'Konfigurasi proyek Firebase belum tersedia di server.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const idToken =
    bearerToken || (typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '');

  if (!idToken) {
    res.status(400).json({
      verified: false,
      code: 'MISSING_TOKEN',
      message: 'ID Token wajib disertakan untuk verifikasi.',
    });
    return;
  }

  try {
    const verified = await verifyFirebaseIdToken(idToken, EXPECTED_FIREBASE_PROJECT_ID);
    const sessionUserId = resolveOrCreateSession(req, res, true);
    if (sessionUserId && verified.uid) {
      vault.markSessionAuthenticated(sessionUserId, verified.uid);
    }
    res.json({
      verified: true,
      user: verified,
      sessionToken: req.sessionToken,
    });
  } catch (err) {
    res.status(401).json({
      verified: false,
      code: 'INVALID_TOKEN',
      message: err instanceof Error ? err.message : 'ID Token tidak valid.',
    });
  }
});

// Issue / restore opaque isolated session token (kept in client memory + optional HTTPS HttpOnly cookie)
app.get('/api/settings/session', (req: RequestWithSession, res: Response) => {
  resolveOrCreateSession(req, res, true);
  res.json({
    ok: true,
    sessionToken: req.sessionToken,
    persistentStorageConfigured: vault.isPersistentSecretConfigured(),
    keyPersistence: vault.getPersistenceMode(),
    persistenceWarning: vault.getPersistenceWarning(),
  });
});

// Status endpoint for per-user Gemini API key manager (never returns secret)
app.get('/api/settings/gemini-key/status', (req: RequestWithSession, res: Response) => {
  const userId = resolveOrCreateSession(req, res, false);
  res.json(buildStatusPayload(userId, req));
});

// Save & live-validate user Gemini API key (AES-256-GCM encrypted in isolated server vault)
app.post(
  '/api/settings/gemini-key',
  requireSafeOriginOnMutation,
  rateLimitApi(10),
  async (req: RequestWithSession, res: Response) => {
    const userId = resolveOrCreateSession(req, res, true)!;
    const validation = validateApiKeyInput(req.body?.apiKey);
    if (!validation.ok) {
      res.status(400).json({
        saved: false,
        connected: false,
        status: 400,
        code: 'INVALID_REQUEST',
        message: validation.message,
        hint: 'Salin API Key langsung dari https://aistudio.google.com/app/apikey.',
        sessionToken: req.sessionToken,
      });
      return;
    }

    const modelCheck = enforceFreeModeModel(req.body?.model);
    if (!modelCheck.ok) {
      res.status(modelCheck.error.status).json({
        saved: false,
        connected: false,
        ...modelCheck.error,
        sessionToken: req.sessionToken,
      });
      return;
    }

    const submittedKey = validation.key;
    const model = modelCheck.model;

    // Validate with a real connection test BEFORE saving so invalid keys never overwrite working ones
    const testResult = await runRealGeminiTest(submittedKey, model);
    const now = Date.now();

    if (!testResult.ok) {
      const isLimit = testResult.error.status === 429;
      if (isLimit && testResult.error.retryAfterSeconds) {
        res.setHeader('Retry-After', String(testResult.error.retryAfterSeconds));
      }
      const nextLimitInfo = isLimit
        ? {
            kind: testResult.error.limitKind ?? ('rate_limit' as const),
            retryAfterSeconds: testResult.error.retryAfterSeconds ?? null,
            retryAt: testResult.error.retryAt ?? null,
            at: now,
          }
        : null;
      vault.updateStatus(userId, {
        connectionState: 'failed',
        lastTestedAt: now,
        lastTestedModel: model,
        lastLatencyMs: testResult.latencyMs,
        quotaStatus: isLimit ? 'limited' : 'unknown',
        limitInfo: nextLimitInfo,
        lastError: { ...testResult.error, at: now },
      });

      res.status(testResult.error.status).json({
        saved: false,
        connected: false,
        ...testResult.error,
        model,
        lastTestedAt: now,
        latencyMs: testResult.latencyMs,
        quotaStatus: isLimit ? 'limited' : 'unknown',
        limitInfo: nextLimitInfo,
        sessionToken: req.sessionToken,
      });
      return;
    }

    const maskedKey = vault.setUserKey(userId, submittedKey);
    vault.updateStatus(userId, {
      connectionState: 'connected',
      lastTestedAt: now,
      lastTestedModel: model,
      lastLatencyMs: testResult.latencyMs,
      lastError: null,
      quotaStatus: 'available',
      limitInfo: null,
    });

    res.json({
      saved: true,
      connected: true,
      status: 200,
      keySource: 'user',
      maskedKey,
      model,
      latencyMs: testResult.latencyMs,
      lastTestedAt: now,
      quotaStatus: 'available',
      limitInfo: null,
      persistentStorageConfigured: vault.isPersistentSecretConfigured(),
      sessionToken: req.sessionToken,
      message: `API Key tersimpan terenkripsi dan terhubung ke ${model}.`,
    });
  }
);

// Test saved user key (or server env key if no user key exists)
async function handleTestConnection(req: RequestWithSession, res: Response) {
  const userId = resolveOrCreateSession(req, res, true)!;
  const effective = resolveEffectiveApiKey(userId);
  const now = Date.now();

  if (!effective.apiKey) {
    const errObj: FriendlyApiError = {
      status: 503,
      code: 'NOT_CONFIGURED',
      message: 'Belum ada Gemini API Key yang tersimpan.',
      hint: 'Masukkan API Key Anda melalui Settings → Gemini API atau API Key Center lalu tekan Save API Key.',
    };
    vault.updateStatus(userId, {
      connectionState: 'failed',
      lastTestedAt: now,
      lastError: { ...errObj, at: now },
    });
    res.status(503).json({
      connected: false,
      ...errObj,
      keySource: 'none',
      lastTestedAt: now,
      quotaStatus: 'unknown',
      sessionToken: req.sessionToken,
    });
    return;
  }

  const modelCheck = enforceFreeModeModel(req.body?.model);
  if (!modelCheck.ok) {
    vault.updateStatus(userId, {
      connectionState: 'failed',
      lastTestedAt: now,
      lastTestedModel: typeof req.body?.model === 'string' ? req.body.model : null,
      lastError: { ...modelCheck.error, at: now },
    });
    res.status(modelCheck.error.status).json({
      connected: false,
      ...modelCheck.error,
      lastTestedAt: now,
      sessionToken: req.sessionToken,
    });
    return;
  }

  const model = modelCheck.model;
  const testResult = await runRealGeminiTest(effective.apiKey, model);

  if (!testResult.ok) {
    const isLimit = testResult.error.status === 429;
    if (isLimit && testResult.error.retryAfterSeconds) {
      res.setHeader('Retry-After', String(testResult.error.retryAfterSeconds));
    }
    const nextLimitInfo = isLimit
      ? {
          kind: testResult.error.limitKind ?? ('rate_limit' as const),
          retryAfterSeconds: testResult.error.retryAfterSeconds ?? null,
          retryAt: testResult.error.retryAt ?? null,
          at: now,
        }
      : null;
    vault.updateStatus(userId, {
      connectionState: 'failed',
      lastTestedAt: now,
      lastTestedModel: model,
      lastLatencyMs: testResult.latencyMs,
      quotaStatus: isLimit ? 'limited' : 'unknown',
      limitInfo: nextLimitInfo,
      lastError: { ...testResult.error, at: now },
    });
    res.status(testResult.error.status).json({
      connected: false,
      ...testResult.error,
      keySource: effective.source,
      maskedKey: effective.maskedKey,
      model,
      latencyMs: testResult.latencyMs,
      lastTestedAt: now,
      quotaStatus: isLimit ? 'limited' : 'unknown',
      limitInfo: nextLimitInfo,
      sessionToken: req.sessionToken,
    });
    return;
  }

  vault.updateStatus(userId, {
    connectionState: 'connected',
    lastTestedAt: now,
    lastTestedModel: model,
    lastLatencyMs: testResult.latencyMs,
    lastError: null,
    quotaStatus: 'available',
    limitInfo: null,
  });

  res.json({
    connected: true,
    status: 200,
    keySource: effective.source,
    maskedKey: effective.maskedKey,
    model,
    latencyMs: testResult.latencyMs,
    reply: testResult.reply,
    lastTestedAt: now,
    quotaStatus: 'available',
    limitInfo: null,
    sessionToken: req.sessionToken,
  });
}

app.post(
  '/api/settings/gemini-key/test',
  requireSafeOriginOnMutation,
  rateLimitApi(12),
  handleTestConnection
);

app.post(
  '/api/gemini/test',
  requireSafeOriginOnMutation,
  rateLimitApi(12),
  handleTestConnection
);

// Remove user's saved Gemini API key from the encrypted server vault
app.delete(
  '/api/settings/gemini-key',
  requireSafeOriginOnMutation,
  rateLimitApi(15),
  (req: RequestWithSession, res: Response) => {
    const userId = resolveOrCreateSession(req, res, false);
    if (userId) {
      vault.deleteUserKey(userId);
    }
    const payload = buildStatusPayload(userId, req);
    res.json({
      removed: true,
      ...payload,
      sessionToken: req.sessionToken,
    });
  }
);

// Health & server configuration status (reflects caller's session key if present)
app.get('/api/health', (req: RequestWithSession, res: Response) => {
  const userId = resolveOrCreateSession(req, res, false);
  const effective = resolveEffectiveApiKey(userId);
  const warning = vault.getPersistenceWarning();
  const warnings = warning ? [warning] : [];
  const serverQuota =
    effective.source === 'server'
      ? (() => {
          const caller = resolveQuotaCaller(req, userId);
          return serverKeyDailyQuota.peek(caller.callerId, caller.isAuthenticated);
        })()
      : null;

  res.json({
    ok: true,
    configured: effective.source !== 'none',
    keySource: effective.source,
    maskedKey: effective.maskedKey,
    provider: 'Google Gemini API',
    defaultModel: 'gemini-helium',
    freeMode: true,
    persistentStorageConfigured: vault.isPersistentSecretConfigured(),
    keyPersistence: vault.getPersistenceMode(),
    persistenceWarning: warning,
    warnings,
    vaultStats: vault.getStats(),
    serverQuotaConfig: serverKeyDailyQuota.getConfig(),
    serverQuota,
    models: FREE_TIER_MODELS,
  });
});

// Status dashboard snapshot (non-sensitive metadata only)
app.get('/api/gemini/status', (req: RequestWithSession, res: Response) => {
  const userId = resolveOrCreateSession(req, res, false);
  res.json(buildStatusPayload(userId, req));
});

// Simple models endpoint
app.get('/api/models', (_req: Request, res: Response) => {
  res.json({
    models: FREE_TIER_MODELS,
    defaultModel: 'gemini-helium',
    freeMode: true,
    source: 'curated',
  });
});

// Live Model Manager endpoint (uses caller's key or server key)
app.get('/api/gemini/models', rateLimitApi(20), async (req: RequestWithSession, res: Response) => {
  const userId = resolveOrCreateSession(req, res, false);
  const effective = resolveEffectiveApiKey(userId);
  if (!effective.apiKey) {
    res.json({
      models: FREE_TIER_MODELS,
      defaultModel: 'gemini-helium',
      freeMode: true,
      configured: false,
      keySource: 'none',
      source: 'curated',
      note: 'Belum ada API Key aktif. Menampilkan daftar model Free Tier yang didukung.',
    });
    return;
  }

  const live = await fetchAvailableModelsFromApi(effective.apiKey);
  res.json({
    models: live.models,
    defaultModel: 'gemini-helium',
    freeMode: true,
    configured: true,
    keySource: effective.source,
    source: live.source,
    discoveredCount: 'discoveredCount' in live ? live.discoveredCount : undefined,
    note:
      live.source === 'api'
        ? 'Daftar model diperiksa langsung melalui Google Gemini API. Hanya model Free Tier yang diaktifkan dalam Free Mode.'
        : 'Menampilkan katalog model Free Tier yang terverifikasi untuk VexX AI.',
  });
});

// Streaming chat & multimodal endpoint (SSE, strictly uses caller's saved key or server env fallback)
app.post(
  '/api/gemini/chat',
  requireSafeOriginOnMutation,
  rateLimitApi(30),
  async (req: RequestWithSession, res: Response) => {
    const userId = resolveOrCreateSession(req, res, false);
    const effective = resolveEffectiveApiKey(userId);
    if (!effective.apiKey) {
      res.status(503).json({
        status: 503,
        code: 'NOT_CONFIGURED',
        message: 'Belum ada Gemini API Key yang aktif.',
        hint: 'Buka Settings → Gemini API atau API Key Center untuk menyimpan dan menguji API Key Anda.',
      });
      return;
    }

    const {
      model: requestedModel,
      messages,
      systemInstruction,
      thinkingLevel,
      responseStyle,
    } = (req.body ?? {}) as {
      model?: string;
      messages?: IncomingHistoryMessage[];
      systemInstruction?: string;
      thinkingLevel?: string;
      responseStyle?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({
        status: 400,
        code: 'INVALID_REQUEST',
        message: 'Riwayat pesan tidak boleh kosong (400).',
        hint: 'Kirim minimal satu pesan teks atau lampiran.',
      });
      return;
    }

    const modelCheck = enforceFreeModeModel(requestedModel);
    if (!modelCheck.ok) {
      if (userId) vault.updateStatus(userId, { lastError: { ...modelCheck.error, at: Date.now() } });
      res.status(modelCheck.error.status).json(modelCheck.error);
      return;
    }
    const model = modelCheck.model;

    const allowedThinkingLevels = new Set(['minimal', 'low', 'medium', 'high']);
    const safeThinking =
      typeof thinkingLevel === 'string' && allowedThinkingLevels.has(thinkingLevel)
        ? (thinkingLevel as 'minimal' | 'low' | 'medium' | 'high')
        : undefined;

    const styleResolution = resolveResponseStyleInstruction(responseStyle);

    const recentMessages = messages.slice(-30);
    const inputSteps: Array<Record<string, unknown>> = [];

    for (const msg of recentMessages) {
      if (!msg || (msg.role !== 'user' && msg.role !== 'assistant')) continue;
      if (msg.role === 'user') {
        const blocks = buildContentBlocks(String(msg.content ?? ''), msg.attachments);
        if (blocks.length > 0) {
          inputSteps.push({
            type: 'user_input',
            content: blocks,
          });
        }
      } else if (typeof msg.content === 'string' && msg.content.trim()) {
        inputSteps.push({
          type: 'model_output',
          content: [{ type: 'text', text: msg.content.slice(0, 32_000) }],
        });
      }
    }

    if (inputSteps.length === 0) {
      res.status(400).json({
        status: 400,
        code: 'INVALID_REQUEST',
        message: 'Pesan tidak memiliki konten yang dapat diproses (400).',
        hint: 'Tulis pertanyaan atau lampirkan gambar/dokumen yang didukung.',
      });
      return;
    }

    // Enforce daily quota ONLY when using shared server GEMINI_API_KEY (after payload validation)
    if (!enforceServerKeyDailyQuota(req, res, userId, effective.source)) {
      return;
    }

    const instructionParts = [DEFAULT_SYSTEM_INSTRUCTION, styleResolution.instruction];
    if (typeof systemInstruction === 'string' && systemInstruction.trim()) {
      instructionParts.push(`Mode & preferensi khusus:\n${systemInstruction.trim().slice(0, 2000)}`);
    }
    const finalInstruction = instructionParts.join('\n\n');

    // Match the exact documented Interactions API input format:
    // - single text-only turn -> plain string
    // - single multimodal turn -> array of content blocks
    // - multi-turn -> array of user_input / model_output steps
    let interactionInput: unknown = inputSteps;
    if (inputSteps.length === 1 && inputSteps[0].type === 'user_input') {
      const blocks = inputSteps[0].content as Array<Record<string, unknown>>;
      if (blocks.length === 1 && blocks[0].type === 'text' && typeof blocks[0].text === 'string') {
        interactionInput = blocks[0].text;
      } else {
        interactionInput = blocks;
      }
    }

    // Track real client disconnect on `res` (NOT `req.on('close')`, which fires
    // prematurely in Node 18+/22 once express.json() finishes reading the body!).
    let clientDisconnected = false;
    let streamTimedOut = false;
    const upstreamAbort = new AbortController();

    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        upstreamAbort.abort();
      }
    });

    const totalTimer = setTimeout(() => {
      streamTimedOut = true;
      upstreamAbort.abort();
    }, STREAM_TOTAL_TIMEOUT_MS);

    let firstChunkTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
      streamTimedOut = true;
      upstreamAbort.abort();
    }, STREAM_FIRST_BYTE_TIMEOUT_MS);

    const clearFirstChunkTimer = () => {
      if (firstChunkTimer) {
        clearTimeout(firstChunkTimer);
        firstChunkTimer = undefined;
      }
    };

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: Record<string, unknown>) => {
      if (clientDisconnected || res.writableEnded || res.destroyed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Keep idle proxy connections alive while waiting for upstream first token
    const keepaliveTimer = setInterval(() => {
      if (!clientDisconnected && !res.writableEnded && !res.destroyed) {
        res.write(': keepalive\n\n');
      }
    }, 12_000);

    sendEvent('start', { model });

    const ai = createGeminiClient(effective.apiKey);

    const createStream = async (fallbackThinking: boolean) => {
      const genConfig: Record<string, unknown> = {};
      if (fallbackThinking) {
        genConfig.thinking_level = 'low';
      } else if (safeThinking) {
        genConfig.thinking_level = safeThinking;
      }

      return withTimeout(
        ai.interactions.create({
          model,
          input: interactionInput as never,
          system_instruction: finalInstruction,
          ...(Object.keys(genConfig).length > 0 ? { generation_config: genConfig as never } : {}),
          stream: true,
          store: false,
        }),
        STREAM_FIRST_BYTE_TIMEOUT_MS,
        'gemini-stream-open'
      );
    };

    const maxChatAttempts = 1 + DEFAULT_MAX_RETRY_ATTEMPTS; // max 3 total tries (never infinite)
    let attemptsMade = 0;

    try {
      let stream;
      let retryIndex = 0;
      while (true) {
        attemptsMade += 1;
        try {
          try {
            stream = await createStream(false);
          } catch (firstErr) {
            const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
            if (safeThinking && (msg.includes('thinking') || msg.includes('invalid_argument'))) {
              stream = await createStream(true);
            } else {
              throw firstErr;
            }
          }
          break;
        } catch (attemptErr) {
          if (clientDisconnected || streamTimedOut) {
            throw attemptErr;
          }
          const limitKind = classifyLimitKind(attemptErr);
          if (limitKind !== 'rate_limit') {
            // Never retry quota_exceeded or non-limit errors (400/401/403/404/500/timeout)
            throw attemptErr;
          }
          const retryAfterMs = extractRetryAfterMsFromError(attemptErr);
          const decision = computeBackoffDelayMs(retryIndex, retryAfterMs, {
            maxRetries: DEFAULT_MAX_RETRY_ATTEMPTS,
          });
          if (!decision.shouldRetry) {
            throw attemptErr;
          }
          retryIndex += 1;
          clearFirstChunkTimer();
          const retryAfterSeconds = Math.max(1, Math.ceil(decision.delayMs / 1000));
          sendEvent('status', {
            state: 'retrying',
            attempt: retryIndex,
            maxAttempts: DEFAULT_MAX_RETRY_ATTEMPTS,
            waitMs: decision.delayMs,
            retryAfterSeconds,
            reason: decision.reason === 'retry_after' ? 'retry_after' : 'exponential_backoff',
          });
          const completedWait = await waitWithAbort(decision.delayMs, upstreamAbort.signal);
          if (!completedWait || clientDisconnected) {
            return;
          }
        }
      }

      let emittedAnyText = false;
      const iterator = stream[Symbol.asyncIterator]();
      const abortPromise = new Promise<IteratorReturnResult<never>>((_resolve, reject) => {
        if (upstreamAbort.signal.aborted) {
          reject(new Error('Upstream aborted'));
          return;
        }
        upstreamAbort.signal.addEventListener(
          'abort',
          () => reject(new Error(streamTimedOut ? 'Timeout waiting for Gemini response stream' : 'Client disconnected')),
          { once: true }
        );
      });

      while (!clientDisconnected && !upstreamAbort.signal.aborted) {
        const nextResult = await Promise.race([iterator.next(), abortPromise]);
        if (nextResult.done) break;
        const parsed = extractGeminiEventText(nextResult.value);
        if (parsed.errorMessage) {
          clearFirstChunkTimer();
          throw Object.assign(new Error(parsed.errorMessage), {
            status: parsed.errorStatus ?? 500,
          });
        }
        if (parsed.text) {
          clearFirstChunkTimer();
          emittedAnyText = true;
          sendEvent('delta', { text: parsed.text });
        }
      }
      void iterator.return?.().catch(() => {});
      clearFirstChunkTimer();

      if (streamTimedOut) {
        throw new Error('Timeout waiting for Gemini response stream');
      }

      if (!clientDisconnected) {
        if (!emittedAnyText) {
          const emptyErr: FriendlyApiError = {
            status: 502,
            code: 'EMPTY_RESPONSE',
            message: 'Model Gemini tidak mengirimkan teks jawaban.',
            hint: 'Ini bukan error kuota habis. Klik Coba lagi beberapa saat nanti.',
          };
          if (userId) {
            vault.updateStatus(userId, { lastError: { ...emptyErr, at: Date.now() } });
          }
          sendEvent('error', { ...emptyErr });
        } else {
          if (userId) {
            vault.updateStatus(userId, {
              connectionState: 'connected',
              quotaStatus: 'available',
              limitInfo: null,
              lastError: null,
            });
          }
          sendEvent('done', { ok: true, model });
        }
      }
    } catch (err) {
      clearFirstChunkTimer();
      if (!clientDisconnected) {
        const effectiveErr = streamTimedOut
          ? new Error('Timeout: Gemini API terlalu lama merespons.')
          : err;
        const mapped = mapGeminiError(effectiveErr, effective.apiKey, {
          attempts: attemptsMade,
          maxAttempts: maxChatAttempts,
        });
        const isLimit = mapped.status === 429;
        if (userId) {
          const prevStatus = vault.getStatus(userId);
          vault.updateStatus(userId, {
            quotaStatus: isLimit ? 'limited' : prevStatus?.quotaStatus,
            limitInfo: isLimit
              ? {
                  kind: mapped.limitKind ?? 'rate_limit',
                  retryAfterSeconds: mapped.retryAfterSeconds ?? null,
                  retryAt: mapped.retryAt ?? null,
                  attempts: mapped.attempts,
                  maxAttempts: mapped.maxAttempts,
                  at: Date.now(),
                }
              : prevStatus?.limitInfo ?? null,
            lastError: { ...mapped, at: Date.now() },
          });
        }
        sendEvent('error', {
          status: mapped.status,
          code: mapped.code,
          message: mapped.message,
          hint: mapped.hint,
          retryAfterSeconds: mapped.retryAfterSeconds,
          retryAt: mapped.retryAt,
          limitKind: mapped.limitKind,
          attempts: mapped.attempts,
          maxAttempts: mapped.maxAttempts,
        });
      }
    } finally {
      clearFirstChunkTimer();
      clearTimeout(totalTimer);
      clearInterval(keepaliveTimer);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }
  }
);

// Real server-side DOCX & XLSX document text/table extraction (OpenXML via JSZip)
app.post(
  '/api/documents/extract',
  requireSafeOriginOnMutation,
  rateLimitApi(25),
  async (req: Request, res: Response) => {
    const { name, base64Data } = (req.body ?? {}) as { name?: string; base64Data?: string };
    const safeName = sanitizeAttachmentName(name, 'dokumen');
    const ext = safeName.split('.').pop()?.toLowerCase() ?? '';

    if (typeof base64Data !== 'string' || !base64Data.trim()) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_REQUEST',
        message: 'Data dokumen tidak boleh kosong.',
      });
      return;
    }
    if (base64Data.length > MAX_BASE64_PDF_CHARS) {
      res.status(413).json({
        ok: false,
        code: 'FILE_TOO_LARGE',
        message: 'Ukuran dokumen maksimal 10 MB.',
      });
      return;
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64Data, 'base64');
    } catch {
      res.status(400).json({
        ok: false,
        code: 'INVALID_BASE64',
        message: 'Format data dokumen tidak valid.',
      });
      return;
    }

    try {
      if (ext === 'docx') {
        const extracted = await extractDocxText(buffer);
        res.json({ ok: true, name: safeName, ...extracted });
        return;
      }
      if (ext === 'xlsx') {
        const extracted = await extractXlsxText(buffer);
        res.json({ ok: true, name: safeName, ...extracted });
        return;
      }
      res.status(400).json({
        ok: false,
        code: 'UNSUPPORTED_FORMAT',
        message: `Format "${ext || 'tidak dikenal'}" belum didukung oleh ekstraktor OpenXML. Gunakan .docx atau .xlsx.`,
      });
    } catch (err) {
      res.status(422).json({
        ok: false,
        code: 'EXTRACTION_FAILED',
        message: err instanceof Error ? err.message : 'Gagal mengekstrak isi dokumen.',
      });
    }
  }
);

// Real Gemini AI Image Studio generation (explicit opt-in; never returns mock images)
app.post(
  '/api/gemini/image/generate',
  requireSafeOriginOnMutation,
  rateLimitApi(10),
  async (req: RequestWithSession, res: Response) => {
    const { prompt, aspectRatio, model: requestedModel, quality } = (req.body ?? {}) as {
      prompt?: string;
      aspectRatio?: string;
      model?: string;
      quality?: string;
    };

    const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 2000) : '';
    if (!cleanPrompt) {
      res.status(400).json({
        ok: false,
        status: 400,
        code: 'INVALID_REQUEST',
        message: 'Deskripsi gambar (prompt) tidak boleh kosong.',
      });
      return;
    }

    const trimmedModel = typeof requestedModel === 'string' ? requestedModel.trim() : '';
    if (trimmedModel && !ALLOWED_IMAGE_GEN_MODELS.has(trimmedModel)) {
      res.status(400).json({
        ok: false,
        status: 400,
        code: 'INVALID_IMAGE_MODEL',
        message: `Model "${trimmedModel}" tidak mendukung pembuatan gambar.`,
        hint: 'Gunakan model pembuat gambar resmi Google AI Studio: gemini-3.1-flash-lite-image atau gemini-nano-banana-3.',
      });
      return;
    }

    const selectedModel = trimmedModel || 'gemini-3.1-flash-lite-image';

    const trimmedRatio = typeof aspectRatio === 'string' ? aspectRatio.trim() : '';
    if (trimmedRatio && !ALLOWED_IMAGE_ASPECT_RATIOS.has(trimmedRatio)) {
      res.status(400).json({
        ok: false,
        status: 400,
        code: 'INVALID_ASPECT_RATIO',
        message: `Rasio gambar "${trimmedRatio}" tidak didukung.`,
        hint: 'Pilih salah satu rasio resmi: 1:1, 16:9, 9:16, 4:3, 3:4, 3:2, 2:3, 4:5, 5:4, atau 21:9.',
      });
      return;
    }

    const safeRatio = trimmedRatio || '1:1';

    const userId = resolveOrCreateSession(req, res, false);
    const effective = resolveEffectiveApiKey(userId);
    if (!effective.apiKey) {
      res.status(503).json({
        ok: false,
        status: 503,
        code: 'NOT_CONFIGURED',
        message: 'Belum ada Gemini API Key yang aktif untuk membuat gambar.',
        hint: 'Masukkan API Key Google AI Studio yang mendukung generasi gambar (billing aktif) melalui Settings → Gemini API atau API Key Center.',
      });
      return;
    }

    // Enforce daily quota ONLY when using shared server GEMINI_API_KEY
    if (!enforceServerKeyDailyQuota(req, res, userId, effective.source)) {
      return;
    }

    const responseFormat: Record<string, unknown> = {
      type: 'image',
      aspect_ratio: safeRatio,
    };

    const resolvedQuality =
      selectedModel === 'gemini-nano-banana-3'
        ? typeof quality === 'string' && ALLOWED_IMAGE_QUALITIES.has(quality)
          ? quality
          : '1K'
        : 'Standard';

    if (selectedModel === 'gemini-nano-banana-3') {
      responseFormat.image_size = resolvedQuality;
    }

    const ai = createGeminiClient(effective.apiKey);
    const started = Date.now();
    const maxImageRetries = 1;
    const maxImageAttempts = 1 + maxImageRetries;
    let attemptsMade = 0;

    try {
      let interaction;
      let retryIndex = 0;
      while (true) {
        attemptsMade += 1;
        try {
          interaction = await withTimeout(
            ai.interactions.create({
              model: selectedModel,
              input: cleanPrompt,
              response_format: responseFormat as never,
              store: false,
            }),
            60_000,
            'gemini-image-generate'
          );
          break;
        } catch (attemptErr) {
          const limitKind = classifyLimitKind(attemptErr);
          if (limitKind !== 'rate_limit') {
            throw attemptErr;
          }
          const retryAfterMs = extractRetryAfterMsFromError(attemptErr);
          const decision = computeBackoffDelayMs(retryIndex, retryAfterMs, {
            maxRetries: maxImageRetries,
          });
          if (!decision.shouldRetry) {
            throw attemptErr;
          }
          retryIndex += 1;
          await waitWithAbort(decision.delayMs);
        }
      }

      let imgData = interaction.output_image?.data;
      let imgMime = interaction.output_image?.mime_type;

      if (!imgData) {
        // Fallback: inspect steps for image block (never treat text output as an image)
        for (const step of interaction.steps ?? []) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content) {
              if (block.type === 'image' && block.data) {
                imgData = block.data;
                imgMime = block.mime_type;
                break;
              }
            }
          }
          if (imgData) break;
        }
      }

      if (!imgData) {
        res.status(502).json({
          ok: false,
          status: 502,
          code: 'NO_IMAGE_OUTPUT',
          message: 'Model tidak mengembalikan data gambar untuk prompt ini.',
          hint: 'Ini bukan error kuota habis. Coba perjelas deskripsi gambar atau pastikan API Key Anda memiliki akses ke model generasi gambar.',
          model: selectedModel,
        });
        return;
      }

      if (userId) {
        vault.updateStatus(userId, {
          quotaStatus: 'available',
          limitInfo: null,
          lastError: null,
        });
      }

      const mimeType = imgMime || 'image/png';
      res.json({
        ok: true,
        model: selectedModel,
        aspectRatio: safeRatio,
        quality: resolvedQuality,
        mimeType,
        imageDataUrl: `data:${mimeType};base64,${imgData}`,
        latencyMs: Date.now() - started,
      });
    } catch (err) {
      const mapped = mapGeminiError(err, effective.apiKey, {
        attempts: attemptsMade,
        maxAttempts: maxImageAttempts,
      });
      const isLimit = mapped.status === 429;
      if (isLimit && mapped.retryAfterSeconds) {
        res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
      }
      if (userId) {
        const prevStatus = vault.getStatus(userId);
        vault.updateStatus(userId, {
          quotaStatus: isLimit ? 'limited' : prevStatus?.quotaStatus,
          limitInfo: isLimit
            ? {
                kind: mapped.limitKind ?? 'rate_limit',
                retryAfterSeconds: mapped.retryAfterSeconds ?? null,
                retryAt: mapped.retryAt ?? null,
                attempts: mapped.attempts,
                maxAttempts: mapped.maxAttempts,
                at: Date.now(),
              }
            : prevStatus?.limitInfo ?? null,
          lastError: { ...mapped, at: Date.now() },
        });
      }
      const waitNote = mapped.retryAfterSeconds
        ? ` Tunggu ${formatRetryWaitIndonesian(mapped.retryAfterSeconds)} sebelum mencoba lagi.`
        : '';
      const imageHint =
        mapped.status === 429
          ? `${mapped.hint}${waitNote}`
          : mapped.status === 403 || mapped.status === 404
            ? `Model generasi gambar (${selectedModel}) tidak tersedia untuk API Key saat ini atau memerlukan billing aktif di Google AI Studio. Fitur chat teks tetap berjalan normal dan model tidak diubah otomatis.`
            : mapped.hint;
      res.status(mapped.status).json({
        ok: false,
        status: mapped.status,
        code: mapped.code,
        limitKind: mapped.limitKind,
        retryAfterSeconds: mapped.retryAfterSeconds,
        retryAt: mapped.retryAt,
        attempts: mapped.attempts,
        maxAttempts: mapped.maxAttempts,
        message: mapped.message,
        hint: imageHint,
        model: selectedModel,
      });
    }
  }
);

// Gemini Text-to-Speech (v1beta audioAi; returns real WAV audio or real error so client can fall back to browser speechSynthesis)
app.post(
  '/api/gemini/tts',
  requireSafeOriginOnMutation,
  rateLimitApi(20),
  async (req: RequestWithSession, res: Response) => {
    const { text, voice, language } = (req.body ?? {}) as {
      text?: string;
      voice?: string;
      language?: string;
    };

    const cleanText = typeof text === 'string' ? text.trim().slice(0, MAX_TTS_TEXT_CHARS) : '';
    if (!cleanText) {
      res.status(400).json({
        ok: false,
        status: 400,
        code: 'INVALID_REQUEST',
        message: 'Teks untuk dibacakan tidak boleh kosong.',
      });
      return;
    }

    const userId = resolveOrCreateSession(req, res, false);
    const effective = resolveEffectiveApiKey(userId);
    if (!effective.apiKey) {
      res.status(503).json({
        ok: false,
        status: 503,
        code: 'NOT_CONFIGURED',
        message: 'Belum ada Gemini API Key yang aktif untuk sintesis suara.',
        hint: 'Suara browser akan digunakan sebagai alternatif.',
      });
      return;
    }

    if (!enforceServerKeyDailyQuota(req, res, userId, effective.source)) {
      return;
    }

    try {
      const result = await withTimeout(
        synthesizeSpeechWithGemini({
          apiKey: effective.apiKey,
          text: cleanText,
          voice,
          language,
        }),
        30_000,
        'gemini-tts'
      );
      res.json({
        ok: true,
        ...result,
      });
    } catch (err) {
      const mapped = mapGeminiError(err, effective.apiKey);
      if (mapped.status === 429 && mapped.retryAfterSeconds) {
        res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
      }
      res.status(mapped.status).json({
        ok: false,
        status: mapped.status,
        code: mapped.code,
        limitKind: mapped.limitKind,
        retryAfterSeconds: mapped.retryAfterSeconds,
        message: mapped.message,
        hint: mapped.hint,
      });
    }
  }
);

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const srcAssetsPath = path.resolve(__dirname, 'src/assets');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
    }
    if (fs.existsSync(srcAssetsPath)) {
      app.use('/src/assets', express.static(srcAssetsPath));
    }
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VexX AI server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VexX AI server:', err);
  process.exit(1);
});
