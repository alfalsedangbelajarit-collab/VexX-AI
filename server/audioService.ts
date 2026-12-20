import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { ALLOWED_TTS_VOICES } from './securityGuards';

export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const DEFAULT_TTS_VOICE = 'Kore';
export const MAX_TTS_TEXT_CHARS = 3_000;

const ALLOWED_TTS_LANGUAGES = new Set([
  'id-ID',
  'en-US',
  'en-GB',
  'ja-JP',
  'ko-KR',
  'ar-SA',
]);

// Audio TTS requires v1beta; cache clients by hashed API key (bounded)
const audioClientCache = new Map<string, GoogleGenAI>();
const MAX_CACHED_CLIENTS = 32;

const envAudioAi = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

function getAudioAiClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (envAudioAi && process.env.GEMINI_API_KEY?.trim() === trimmed) {
    return envAudioAi;
  }
  const cacheKey = crypto.createHash('sha256').update(trimmed).digest('hex');
  const cached = audioClientCache.get(cacheKey);
  if (cached) return cached;

  if (audioClientCache.size >= MAX_CACHED_CLIENTS) {
    const oldest = audioClientCache.keys().next().value;
    if (oldest) audioClientCache.delete(oldest);
  }

  const client = new GoogleGenAI({
    apiKey: trimmed,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  audioClientCache.set(cacheKey, client);
  return client;
}

export function resolveSafeTtsVoice(rawVoice: unknown): string {
  if (typeof rawVoice === 'string' && ALLOWED_TTS_VOICES.has(rawVoice.trim())) {
    return rawVoice.trim();
  }
  return DEFAULT_TTS_VOICE;
}

export function resolveSafeTtsLanguage(rawLang: unknown): string {
  if (typeof rawLang === 'string' && ALLOWED_TTS_LANGUAGES.has(rawLang.trim())) {
    return rawLang.trim();
  }
  return 'id-ID';
}

export async function synthesizeSpeechWithGemini(params: {
  apiKey: string;
  text: string;
  voice?: unknown;
  language?: unknown;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  voice: string;
  language: string;
  model: string;
}> {
  const voice = resolveSafeTtsVoice(params.voice);
  const language = resolveSafeTtsLanguage(params.language);
  const audioAi = getAudioAiClient(params.apiKey);

  const interaction = await audioAi.interactions.create({
    model: GEMINI_TTS_MODEL,
    input: [
      {
        type: 'text',
        text: params.text.slice(0, MAX_TTS_TEXT_CHARS),
        annotations: [
          {
            type: 'speech_metadata',
            style: 'Clear, natural, warm assistant tone',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language,
          voice,
        },
      ],
    },
    store: false,
  } as never);

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw Object.assign(new Error('Gemini TTS tidak mengembalikan data audio.'), {
      status: 502,
      code: 'NO_AUDIO_OUTPUT',
    });
  }

  // Unary Gemini 3.8 TTS returns a complete WAV file (RIFF header, 24kHz mono 16-bit)
  return {
    audioBase64: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
    voice,
    language,
    model: GEMINI_TTS_MODEL,
  };
}
