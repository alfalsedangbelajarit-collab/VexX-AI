export type ResponseStyleId =
  | 'normal'
  | 'concise'
  | 'detailed'
  | 'professional'
  | 'casual'
  | 'academic';

export const RESPONSE_STYLE_INSTRUCTIONS: Record<ResponseStyleId, string> = {
  normal:
    'Gaya Normal: natural, ramah, jelas, dan adaptif. Pertanyaan sederhana dijawab ringkas, pertanyaan teknis dijawab cukup lengkap.',
  concise:
    'Gaya Singkat: jawab langsung ke inti dalam 1–4 kalimat pendek atau poin padat. Hindari basa-basi dan pengulangan.',
  detailed:
    'Gaya Detail: berikan penjelasan menyeluruh, mendalam, terstruktur dengan contoh konkret, pertimbangan penting, dan langkah praktis.',
  professional:
    'Gaya Profesional: gunakan bahasa formal, rapi, lugas, dan objektif layaknya konsultan atau rekan kerja senior. Hindari slang.',
  casual:
    'Gaya Santai: gunakan bahasa sehari-hari yang akrab, ringan, dan mudah dipahami seperti mengobrol dengan teman yang pintar, namun tetap akurat.',
  academic:
    'Gaya Akademik: gunakan struktur ilmiah yang sistematis, definisi presisi, terminologi tepat, penalaran logis, dan sebutkan batasan/asumsi bila relevan.',
};

export function resolveResponseStyleInstruction(rawStyle: unknown): {
  style: ResponseStyleId;
  instruction: string;
} {
  if (typeof rawStyle === 'string' && rawStyle in RESPONSE_STYLE_INSTRUCTIONS) {
    const style = rawStyle as ResponseStyleId;
    return { style, instruction: RESPONSE_STYLE_INSTRUCTIONS[style] };
  }
  return { style: 'normal', instruction: RESPONSE_STYLE_INSTRUCTIONS.normal };
}

export const ALLOWED_IMAGE_GEN_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-3',
]);

export const ALLOWED_IMAGE_ASPECT_RATIOS = new Set([
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
]);

export const ALLOWED_IMAGE_QUALITIES = new Set(['1K', '2K', '4K']);

export function isAllowedImageGenModel(model: unknown): model is string {
  return typeof model === 'string' && ALLOWED_IMAGE_GEN_MODELS.has(model.trim());
}

/**
 * Strip path separators, brackets, newlines, and control chars from filenames
 * so uploaded names cannot spoof document delimiters or headers.
 */
export function sanitizeAttachmentName(rawName: unknown, fallback = 'dokumen'): string {
  const cleaned = String(rawName ?? '')
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ')
    .replace(/[\\/:*?"<>|\[\]]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
]);

export const ALLOWED_TTS_VOICES = new Set([
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Zephyr',
]);

export function normalizeAudioMimeType(mimeType: string): 'audio/mp3' | 'audio/wav' | 'audio/webm' | null {
  const lower = mimeType.trim().toLowerCase();
  if (lower === 'audio/mpeg' || lower === 'audio/mp3') return 'audio/mp3';
  if (lower === 'audio/wav' || lower === 'audio/x-wav') return 'audio/wav';
  if (lower === 'audio/webm') return 'audio/webm';
  return null;
}

/**
 * Lightweight magic-byte check on base64-encoded image/PDF/audio headers to block
 * disguised HTML/executable payloads masquerading with safe MIME types.
 */
export function verifyMagicBytesForBase64(mimeType: string, base64Data: string): boolean {
  const trimmed = base64Data.trim();
  if (!trimmed || trimmed.length < 8) return false;
  let head: Buffer;
  try {
    head = Buffer.from(trimmed.slice(0, 32), 'base64');
  } catch {
    return false;
  }
  if (head.byteLength < 4) return false;

  switch (mimeType.trim().toLowerCase()) {
    case 'image/png':
      return head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    case 'image/jpeg':
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case 'image/gif':
      return head.subarray(0, 4).toString('ascii') === 'GIF8';
    case 'image/webp':
      return (
        head.byteLength >= 12 &&
        head.subarray(0, 4).toString('ascii') === 'RIFF' &&
        head.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return head.subarray(0, 4).toString('ascii') === '%PDF';
    case 'audio/mpeg':
    case 'audio/mp3': {
      // Either ID3v2 tag header ("ID3") or MPEG audio frame sync (11 set bits)
      const isId3 = head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33;
      const isMpegFrame = head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
      return isId3 || isMpegFrame;
    }
    case 'audio/wav':
    case 'audio/x-wav':
      return (
        head.byteLength >= 12 &&
        head.subarray(0, 4).toString('ascii') === 'RIFF' &&
        head.subarray(8, 12).toString('ascii') === 'WAVE'
      );
    case 'audio/webm':
      // EBML container header used by WebM audio
      return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
    default:
      return false;
  }
}

/**
 * Bounded per-key sliding-window rate limiter that prunes expired entries
 * to prevent unbounded memory growth under traffic spikes.
 */
export class BoundedRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private readonly maxKeys: number;
  private readonly windowMs: number;

  constructor(maxKeys = 5_000, windowMs = 60_000) {
    this.maxKeys = maxKeys;
    this.windowMs = windowMs;
  }

  public checkDetailed(
    key: string,
    maxRequests: number,
    now = Date.now()
  ): { allowed: boolean; remaining: number; resetAt: number; retryAfterSeconds: number } {
    if (this.buckets.size >= this.maxKeys) {
      this.prune(now);
      if (this.buckets.size >= this.maxKeys) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey) this.buckets.delete(oldestKey);
      }
    }

    const existing = this.buckets.get(key);
    if (!existing || now > existing.resetAt) {
      const resetAt = now + this.windowMs;
      this.buckets.set(key, { count: 1, resetAt });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAt,
        retryAfterSeconds: 0,
      };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: existing.resetAt,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      resetAt: existing.resetAt,
      retryAfterSeconds: 0,
    };
  }

  public check(key: string, maxRequests: number, now = Date.now()): boolean {
    return this.checkDetailed(key, maxRequests, now).allowed;
  }

  public prune(now = Date.now()): number {
    let removed = 0;
    for (const [k, v] of this.buckets.entries()) {
      if (now > v.resetAt) {
        this.buckets.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  public size(): number {
    return this.buckets.size;
  }
}
