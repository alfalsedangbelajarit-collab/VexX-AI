import type { ApiLimitInfo, RetryNotice } from '../utils/rateLimit';

export type NavView =
  | 'chat'
  | 'recent'
  | 'explore'
  | 'image-studio'
  | 'image'
  | 'coding'
  | 'writing'
  | 'study'
  | 'translator'
  | 'document'
  | 'brainstorm'
  | 'api-center'
  | 'settings'
  | 'about';

export type AssistantModeId =
  | 'general'
  | 'image'
  | 'coding'
  | 'writing'
  | 'study'
  | 'translator'
  | 'document'
  | 'brainstorm';

export type ResponseStyleId =
  | 'normal'
  | 'concise'
  | 'detailed'
  | 'professional'
  | 'casual'
  | 'academic';

export type SystemPromptPresetId =
  | 'general'
  | 'translator'
  | 'document_writer'
  | 'brainstorm'
  | 'custom';

export type MoonBackgroundId = 'full' | 'crescent' | 'eclipse' | 'horizon';

export type ThemeMode = 'dark' | 'light';

export type FontSizeOption = 'sm' | 'md' | 'lg';

export type ThinkingPreset = 'low' | 'medium' | 'high';

export interface GeminiModelOption {
  id: string;
  name: string;
  description: string;
  tier: string;
  multimodal: boolean;
  freeTierEligible?: boolean;
  supportsText?: boolean;
  supportsImage?: boolean;
  supportsPdf?: boolean;
  recommended?: boolean;
  source?: 'curated' | 'api';
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'audio' | 'text';
  size: number;
  data: string; // base64 for image/pdf/audio, extracted plain text for text/docx/xlsx files
  previewUrl?: string; // data URL for image thumbnails
  extractedFrom?: 'docx' | 'xlsx' | 'csv' | 'text';
}

export interface GeneratedImageMessageData {
  prompt: string;
  model: string;
  aspectRatio: string;
  quality?: string;
  mimeType: string;
  imageDataUrl: string;
  latencyMs?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
  createdAt: number;
  model?: string;
  stopped?: boolean;
  messageKind?: 'text' | 'image';
  imagePrompt?: string;
  imageAspectRatio?: string;
  imageQuality?: string;
  generatedImage?: GeneratedImageMessageData;
  retryNotice?: RetryNotice | null;
  error?: {
    code: string;
    message: string;
    hint?: string;
    status?: number;
    retryAfterSeconds?: number;
    retryAt?: number;
    limitKind?: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
    attempts?: number;
    maxAttempts?: number;
  };
}

export interface Conversation {
  id: string;
  title: string;
  mode: AssistantModeId;
  pinned?: boolean;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  model: string;
}

export interface GeneratedImageItem {
  id: string;
  prompt: string;
  model: string;
  aspectRatio: string;
  quality: string;
  mimeType: string;
  imageDataUrl: string;
  createdAt: number;
  latencyMs?: number;
}

export type GeminiTtsVoiceId = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface UserPreferences {
  theme: ThemeMode;
  moonBackground: MoonBackgroundId;
  model: string;
  fontSize: FontSizeOption;
  voiceLanguage: string;
  voiceName?: GeminiTtsVoiceId;
  voiceRate: number;
  responseStyle: ResponseStyleId;
  autoScroll: boolean;
  showParticles: boolean;
  thinkingPreset: ThinkingPreset;
  customInstruction: string;
  systemPromptPresetId?: SystemPromptPresetId;
  sidebarCollapsed?: boolean;
  responseLanguage: 'auto' | 'id' | 'en';
}

export interface ConnectionStatus {
  checked: boolean;
  configured: boolean;
  keySource?: 'user' | 'server' | 'none';
  maskedKey?: string | null;
  keyUpdatedAt?: number | null;
  persistentStorageConfigured?: boolean;
  testing: boolean;
  saving?: boolean;
  removing?: boolean;
  connected: boolean | null;
  httpStatus?: number;
  latencyMs?: number;
  lastTestedAt?: number;
  activeModel?: string;
  message?: string;
  hint?: string;
  quotaStatus?: 'unknown' | 'available' | 'limited';
  limitInfo?: ApiLimitInfo | null;
  lastError?: {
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
}
