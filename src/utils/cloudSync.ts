import type { AssistantModeId, ChatMessage, Conversation } from '../types/vexx';

const VALID_MODES = new Set<AssistantModeId>([
  'general',
  'image',
  'coding',
  'writing',
  'study',
  'translator',
  'document',
  'brainstorm',
]);
const MAX_MESSAGES_PER_DOC = 80;
const MAX_TITLE_LENGTH = 120;
const MAX_MESSAGE_CONTENT_LENGTH = 12_000;

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned || `chat_${Date.now()}`;
}

export interface CloudMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  model?: string;
  stopped?: boolean;
  attachmentNames?: string[];
  error?: {
    code: string;
    message: string;
    hint?: string;
  };
}

export interface CloudConversationPayload {
  id: string;
  ownerId: string;
  title: string;
  mode: AssistantModeId;
  pinned?: boolean;
  model: string;
  messages: CloudMessageRecord[];
  clientUpdatedAt: number;
}

/**
 * Prepares a Conversation for Firestore storage under the 1 MiB document cap:
 * strips binary base64 attachments (retaining file names only), caps title,
 * model, and message count to match firebase-blueprint.json invariants.
 */
export function sanitizeConversationForCloud(
  conv: Conversation,
  ownerId: string
): CloudConversationPayload {
  const id = sanitizeFirestoreId(conv.id);
  const title = (String(conv.title || 'Percakapan Baru').trim() || 'Percakapan Baru').slice(
    0,
    MAX_TITLE_LENGTH
  );
  const mode: AssistantModeId = VALID_MODES.has(conv.mode) ? conv.mode : 'general';
  const model = (String(conv.model || 'gemini-helium').trim() || 'gemini-helium').slice(0, 64);

  const messages: CloudMessageRecord[] = (Array.isArray(conv.messages) ? conv.messages : [])
    .slice(-MAX_MESSAGES_PER_DOC)
    .map((m): CloudMessageRecord => {
      const safeContent =
        m.messageKind === 'image' && !m.content && m.generatedImage?.prompt
          ? `[Gambar dibuat (${m.generatedImage.aspectRatio}): ${m.generatedImage.prompt}]`
          : String(m.content || '');
      const record: CloudMessageRecord = {
        id: sanitizeFirestoreId(m.id),
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: safeContent.slice(0, MAX_MESSAGE_CONTENT_LENGTH),
        createdAt: Number.isFinite(m.createdAt) ? m.createdAt : Date.now(),
      };
      if (m.model) record.model = String(m.model).slice(0, 64);
      if (m.stopped) record.stopped = true;
      if (Array.isArray(m.attachments) && m.attachments.length > 0) {
        record.attachmentNames = m.attachments.slice(0, 5).map((a) => String(a.name || 'file').slice(0, 80));
      } else if (m.generatedImage?.prompt) {
        record.attachmentNames = [`image:${m.generatedImage.aspectRatio}`];
      }
      if (m.error) {
        record.error = {
          code: String(m.error.code || 'ERROR').slice(0, 48),
          message: String(m.error.message || 'Kesalahan tidak diketahui').slice(0, 400),
          ...(m.error.hint ? { hint: String(m.error.hint).slice(0, 400) } : {}),
        };
      }
      return record;
    });

  return {
    id,
    ownerId: sanitizeFirestoreId(ownerId),
    title,
    mode,
    pinned: Boolean(conv.pinned),
    model,
    messages,
    clientUpdatedAt: Number.isFinite(conv.updatedAt) ? conv.updatedAt : Date.now(),
  };
}

export function cloudRecordToConversation(raw: CloudConversationPayload): Conversation {
  const messages: ChatMessage[] = (Array.isArray(raw.messages) ? raw.messages : []).map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    createdAt: m.createdAt,
    model: m.model,
    stopped: m.stopped,
    error: m.error,
  }));

  return {
    id: raw.id,
    title: raw.title,
    mode: VALID_MODES.has(raw.mode) ? raw.mode : 'general',
    pinned: Boolean(raw.pinned),
    model: raw.model || 'gemini-helium',
    messages,
    createdAt: messages[0]?.createdAt ?? raw.clientUpdatedAt ?? Date.now(),
    updatedAt: raw.clientUpdatedAt ?? Date.now(),
  };
}
