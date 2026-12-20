import type { ChatAttachment, Conversation } from '../types/vexx';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_ATTACHMENTS = 5;

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
]);
const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'html',
  'css',
  'xml',
  'yaml',
  'yml',
  'sql',
  'log',
]);

export type ClassifiedFileKind = 'image' | 'pdf' | 'audio' | 'docx' | 'xlsx' | 'text';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generateConversationTitle(promptText: string, hasAttachments = false): string {
  const cleaned = promptText
    .replace(/\s+/g, ' ')
    .replace(/^[#>*\-\s]+/, '')
    .trim();

  if (!cleaned) {
    return hasAttachments ? 'Analisis Lampiran' : 'Percakapan Baru';
  }

  const maxLen = 46;
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.trim()}…`;
}

export function classifyFileKind(fileName: string, mimeType: string): ClassifiedFileKind | null {
  const lowerMime = (mimeType || '').toLowerCase();
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';

  if (ALLOWED_IMAGE_TYPES.has(lowerMime)) return 'image';
  if (ALLOWED_AUDIO_TYPES.has(lowerMime) || ext === 'mp3' || ext === 'wav' || ext === 'webm') {
    return 'audio';
  }
  if (lowerMime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (
    ext === 'docx' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (
    ext === 'xlsx' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return 'xlsx';
  }
  if (lowerMime.startsWith('text/') || lowerMime === 'application/json') return 'text';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || ext === 'gif') {
    return 'image';
  }
  return null;
}

export function validateAttachmentFile(
  fileName: string,
  mimeType: string,
  size: number,
  currentCount: number
): { ok: true; kind: ClassifiedFileKind } | { ok: false; error: string } {
  if (currentCount >= MAX_ATTACHMENTS) {
    return { ok: false, error: `Maksimal ${MAX_ATTACHMENTS} lampiran per pesan.` };
  }
  const kind = classifyFileKind(fileName, mimeType);
  if (!kind) {
    return {
      ok: false,
      error: `Format file "${fileName}" belum didukung. Gunakan gambar (PNG/JPG/WebP/GIF), audio (MP3/WAV/WebM), PDF, DOCX, XLSX, CSV, TXT, atau file kode.`,
    };
  }
  if (kind === 'image' && size > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Ukuran gambar maksimal 8 MB.' };
  }
  if (kind === 'audio' && size > MAX_AUDIO_BYTES) {
    return { ok: false, error: 'Ukuran file audio maksimal 10 MB.' };
  }
  if (kind !== 'image' && kind !== 'audio' && size > MAX_DOC_BYTES) {
    return { ok: false, error: 'Ukuran dokumen maksimal 10 MB.' };
  }
  return { ok: true, kind };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 60) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;

  return new Date(timestamp).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
}

export function sortConversationsWithPins(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    return b.updatedAt - a.updatedAt;
  });
}

export function sortAndFilterConversations(
  conversations: Conversation[],
  query: string
): Conversation[] {
  const q = query.trim().toLowerCase();
  const sorted = sortConversationsWithPins(conversations);
  if (!q) return sorted;
  return sorted.filter(
    (c) =>
      c.title.toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
  );
}

/**
 * Strip markdown syntax for natural Text-to-Speech reading.
 */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' blok kode ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|\*|_)/g, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function isSafeHref(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url, 'https://example.com');
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export function stripAttachmentPreviewForApi(attachments?: ChatAttachment[]) {
  if (!attachments || attachments.length === 0) return undefined;
  return attachments.map(({ name, mimeType, kind, data }) => ({
    name,
    mimeType,
    kind,
    data,
  }));
}

export function exportConversationAsMarkdown(conv: Conversation): string {
  const header = [
    `# ${conv.title}`,
    ``,
    `- Mode: ${conv.mode}`,
    `- Model: ${conv.model}`,
    `- Diperbarui: ${new Date(conv.updatedAt).toLocaleString('id-ID')}`,
    ``,
    `---`,
    ``,
  ];

  const body = conv.messages.map((m) => {
    const speaker = m.role === 'user' ? '## Anda' : '## VexX AI';
    const atts =
      m.attachments && m.attachments.length > 0
        ? `\n*Lampiran: ${m.attachments.map((a) => a.name).join(', ')}*\n`
        : '';
    return `${speaker}${atts}\n${m.content || (m.error ? `Error: ${m.error.message}` : '')}\n`;
  });

  return [...header, ...body].join('\n');
}

export function exportConversationAsJson(conv: Conversation): string {
  const clean = {
    id: conv.id,
    title: conv.title,
    mode: conv.mode,
    pinned: Boolean(conv.pinned),
    model: conv.model,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
    messages: conv.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      createdAt: m.createdAt,
      model: m.model,
      attachmentNames: m.attachments?.map((a) => a.name),
      error: m.error,
    })),
  };
  return JSON.stringify(clean, null, 2);
}

export interface ConversationDateGroup {
  key: 'pinned' | 'today' | 'yesterday' | 'last7days' | 'older';
  label: string;
  items: Conversation[];
}

export function groupConversationsByDate(
  conversations: Conversation[],
  now = Date.now()
): ConversationDateGroup[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayStart = startOfToday.getTime();
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
  const sevenDaysAgoStart = todayStart - 6 * 24 * 60 * 60 * 1000;

  const buckets: Record<ConversationDateGroup['key'], Conversation[]> = {
    pinned: [],
    today: [],
    yesterday: [],
    last7days: [],
    older: [],
  };

  const sorted = sortConversationsWithPins(conversations);
  for (const conv of sorted) {
    if (conv.pinned) {
      buckets.pinned.push(conv);
    } else if (conv.updatedAt >= todayStart) {
      buckets.today.push(conv);
    } else if (conv.updatedAt >= yesterdayStart) {
      buckets.yesterday.push(conv);
    } else if (conv.updatedAt >= sevenDaysAgoStart) {
      buckets.last7days.push(conv);
    } else {
      buckets.older.push(conv);
    }
  }

  const ordered: Array<{ key: ConversationDateGroup['key']; label: string }> = [
    { key: 'pinned', label: 'Disematkan' },
    { key: 'today', label: 'Hari ini' },
    { key: 'yesterday', label: 'Kemarin' },
    { key: 'last7days', label: '7 hari terakhir' },
    { key: 'older', label: 'Lebih lama' },
  ];

  return ordered
    .filter(({ key }) => buckets[key].length > 0)
    .map(({ key, label }) => ({ key, label, items: buckets[key] }));
}

export function exportConversationAsPlainText(conv: Conversation): string {
  const divider = '----------------------------------------';
  const header = [
    conv.title,
    divider,
    `Mode: ${conv.mode}`,
    `Model: ${conv.model}`,
    `Diperbarui: ${new Date(conv.updatedAt).toLocaleString('id-ID')}`,
    divider,
    '',
  ];

  const body = conv.messages.map((m) => {
    const speaker = m.role === 'user' ? 'Anda' : 'VexX AI';
    const atts =
      m.attachments && m.attachments.length > 0
        ? `[Lampiran: ${m.attachments.map((a) => a.name).join(', ')}]\n`
        : '';
    const text =
      m.content || (m.error ? `Error: ${m.error.message}` : m.generatedImage ? `[Gambar dibuat: ${m.generatedImage.prompt}]` : '');
    return `${speaker}:\n${atts}${text}\n`;
  });

  return [...header, ...body].join('\n').trim() + '\n';
}

export function makeSafeDownloadFilename(title: string, ext: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'vexx-chat'}.${ext.replace(/^\./, '')}`;
}
