import type {
  ChatAttachment,
  Conversation,
  GeneratedImageItem,
  UserPreferences,
} from '../types/vexx';
import { DEFAULT_PREFERENCES } from './config';
import type { ClassifiedFileKind } from './chatHelpers';

const PREFS_KEY = 'vexx_ai_preferences_v1';
const CHATS_FALLBACK_KEY = 'vexx_ai_chats_fallback_v1';
const DB_NAME = 'vexx_ai_db';
const DB_VERSION = 2;
const STORE_CONVERSATIONS = 'conversations';
const STORE_IMAGES = 'generated_images';
const STORE_AVATARS = 'avatars';

function canUseLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function canUseIndexedDB(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * Preferences persistence (LocalStorage).
 * Never stores secrets or API keys.
 */
export function loadPreferences(): UserPreferences {
  if (!canUseLocalStorage()) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  if (!canUseLocalStorage()) return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
        const store = db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        const imgStore = db.createObjectStore(STORE_IMAGES, { keyPath: 'id' });
        imgStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_AVATARS)) {
        db.createObjectStore(STORE_AVATARS, { keyPath: 'uid' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

function loadFallbackChats(): Conversation[] {
  if (!canUseLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(CHATS_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFallbackChats(items: Conversation[]): void {
  if (!canUseLocalStorage()) return;
  try {
    const compact = items.slice(0, 30).map((c) => ({
      ...c,
      messages: c.messages.map((m) => ({
        ...m,
        attachments: m.attachments?.map((a) => ({
          ...a,
          data: a.kind === 'text' ? a.data.slice(0, 2000) : '',
          previewUrl: undefined,
        })),
      })),
    }));
    window.localStorage.setItem(CHATS_FALLBACK_KEY, JSON.stringify(compact));
  } catch {
    // Ignore quota failure
  }
}

export async function listConversations(): Promise<Conversation[]> {
  if (!canUseIndexedDB()) {
    return loadFallbackChats().sort((a, b) => b.updatedAt - a.updatedAt);
  }
  try {
    const db = await openDb();
    return await new Promise<Conversation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readonly');
      const store = tx.objectStore(STORE_CONVERSATIONS);
      const req = store.getAll();
      req.onsuccess = () => {
        const result = (req.result as Conversation[]) ?? [];
        resolve(result.sort((a, b) => b.updatedAt - a.updatedAt));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return loadFallbackChats().sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

export async function upsertConversation(conversation: Conversation): Promise<void> {
  if (!canUseIndexedDB()) {
    const current = loadFallbackChats().filter((c) => c.id !== conversation.id);
    saveFallbackChats([conversation, ...current]);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).put(conversation);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const current = loadFallbackChats().filter((c) => c.id !== conversation.id);
    saveFallbackChats([conversation, ...current]);
  }
}

export async function deleteConversationById(id: string): Promise<void> {
  if (!canUseIndexedDB()) {
    saveFallbackChats(loadFallbackChats().filter((c) => c.id !== id));
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    saveFallbackChats(loadFallbackChats().filter((c) => c.id !== id));
  }
}

export async function clearAllConversations(): Promise<void> {
  if (canUseLocalStorage()) {
    window.localStorage.removeItem(CHATS_FALLBACK_KEY);
  }
  if (!canUseIndexedDB()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Already cleared fallback
  }
}

// --- AI Image Studio History (IndexedDB) ---
export async function listGeneratedImages(): Promise<GeneratedImageItem[]> {
  if (!canUseIndexedDB()) return [];
  try {
    const db = await openDb();
    return await new Promise<GeneratedImageItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_IMAGES, 'readonly');
      const req = tx.objectStore(STORE_IMAGES).getAll();
      req.onsuccess = () => {
        const items = (req.result as GeneratedImageItem[]) ?? [];
        resolve(items.sort((a, b) => b.createdAt - a.createdAt));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveGeneratedImage(item: GeneratedImageItem): Promise<void> {
  if (!canUseIndexedDB()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_IMAGES, 'readwrite');
      tx.objectStore(STORE_IMAGES).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage failure
  }
}

export async function deleteGeneratedImageById(id: string): Promise<void> {
  if (!canUseIndexedDB()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_IMAGES, 'readwrite');
      tx.objectStore(STORE_IMAGES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function clearAllGeneratedImages(): Promise<void> {
  if (!canUseIndexedDB()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_IMAGES, 'readwrite');
      tx.objectStore(STORE_IMAGES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

// --- Local Custom Profile Avatar (Device-scoped IndexedDB, no giant blobs in Firestore) ---
export async function saveLocalAvatar(uid: string, dataUrl: string): Promise<void> {
  if (!canUseIndexedDB() || !uid) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AVATARS, 'readwrite');
      tx.objectStore(STORE_AVATARS).put({ uid, dataUrl, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function loadLocalAvatar(uid: string): Promise<string | null> {
  if (!canUseIndexedDB() || !uid) return null;
  try {
    const db = await openDb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_AVATARS, 'readonly');
      const req = tx.objectStore(STORE_AVATARS).get(uid);
      req.onsuccess = () => {
        const record = req.result as { dataUrl?: string } | undefined;
        resolve(record?.dataUrl ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalAvatar(uid: string): Promise<void> {
  if (!canUseIndexedDB() || !uid) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AVATARS, 'readwrite');
      tx.objectStore(STORE_AVATARS).delete(uid);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

/**
 * Resize/compress oversized images (> 1.8 MB or > 1920px) via Canvas to keep
 * mobile memory usage and API payloads lean. Skips GIF to preserve animations.
 */
async function maybeOptimizeImage(file: File, targetMaxPx = 1920): Promise<{
  dataUrl: string;
  mimeType: string;
  size: number;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca gambar'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/gif' || file.size < 1.8 * 1024 * 1024) {
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type || 'image/png',
      size: file.size,
    };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = rawDataUrl;
    });

    const scale = Math.min(1, targetMaxPx / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { dataUrl: rawDataUrl, mimeType: file.type || 'image/png', size: file.size };
    }
    ctx.drawImage(img, 0, 0, width, height);
    const outMime = 'image/jpeg';
    const outDataUrl = canvas.toDataURL(outMime, 0.86);
    const base64Part = outDataUrl.split(',')[1] ?? '';
    const approxBytes = Math.round((base64Part.length * 3) / 4);
    if (approxBytes < file.size) {
      return { dataUrl: outDataUrl, mimeType: outMime, size: approxBytes };
    }
    return { dataUrl: rawDataUrl, mimeType: file.type || 'image/png', size: file.size };
  } catch {
    return { dataUrl: rawDataUrl, mimeType: file.type || 'image/png', size: file.size };
  }
}

export async function compressAvatarFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca foto'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format foto tidak dapat dibaca'));
    el.src = dataUrl;
  });

  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas gambar tidak tersedia');

  // Center-crop square avatar
  const minDim = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - minDim) / 2);
  const sy = Math.max(0, (img.height - minDim) / 2);
  ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export async function fileToAttachment(
  file: File,
  kind: ClassifiedFileKind,
  id: string,
  extractBinaryDoc?: (name: string, base64: string) => Promise<{ text: string; kind: 'docx' | 'xlsx' }>
): Promise<ChatAttachment> {
  if (kind === 'text') {
    const text = await file.text();
    const isCsv = file.name.toLowerCase().endsWith('.csv');
    return {
      id,
      name: file.name,
      mimeType: file.type || (isCsv ? 'text/csv' : 'text/plain'),
      kind: 'text',
      size: file.size,
      data: text,
      extractedFrom: isCsv ? 'csv' : 'text',
    };
  }

  if (kind === 'image') {
    const optimized = await maybeOptimizeImage(file);
    const commaIdx = optimized.dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? optimized.dataUrl.slice(commaIdx + 1) : optimized.dataUrl;
    return {
      id,
      name: file.name,
      mimeType: optimized.mimeType,
      kind: 'image',
      size: optimized.size,
      data: base64,
      previewUrl: optimized.dataUrl,
    };
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

  if ((kind === 'docx' || kind === 'xlsx') && extractBinaryDoc) {
    const extracted = await extractBinaryDoc(file.name, base64);
    return {
      id,
      name: file.name,
      mimeType: 'text/plain',
      kind: 'text',
      size: file.size,
      data: extracted.text,
      extractedFrom: extracted.kind,
    };
  }

  if (kind === 'audio') {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const fallbackMime =
      ext === 'wav' ? 'audio/wav' : ext === 'webm' ? 'audio/webm' : 'audio/mpeg';
    return {
      id,
      name: file.name,
      mimeType: file.type || fallbackMime,
      kind: 'audio',
      size: file.size,
      data: base64,
    };
  }

  return {
    id,
    name: file.name,
    mimeType: file.type || 'application/pdf',
    kind: 'pdf',
    size: file.size,
    data: base64,
  };
}
