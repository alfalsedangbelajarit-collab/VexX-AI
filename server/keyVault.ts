import crypto from 'crypto';
import type { PersistenceAdapter } from './vaultPersistence';

export interface StoredKeyStatus {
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
  limitInfo?: {
    kind: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
    retryAfterSeconds: number | null;
    retryAt: number | null;
    attempts?: number;
    maxAttempts?: number;
    at: number;
  } | null;
}

interface EncryptedRecord {
  iv: string; // base64
  tag: string; // base64
  ciphertext: string; // base64
  maskedKey: string;
  updatedAt: number;
  expiresAt?: number;
}

export interface UserVaultEntry {
  encryptedKey: EncryptedRecord | null;
  status: StoredKeyStatus;
  createdAt: number;
  expiresAt: number;
  lastAccessAt: number;
  firebaseUid?: string | null;
}

export interface PersistedVaultSnapshot {
  entries: Record<string, UserVaultEntry>;
}

export interface EncryptedKeyVaultOptions {
  persistence?: PersistenceAdapter<PersistedVaultSnapshot>;
  sessionTtlMs?: number;
  keyTtlMs?: number;
  idleTtlMs?: number;
  now?: () => number;
}

const DEFAULT_PERSISTENT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const DEFAULT_EPHEMERAL_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_KEY_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const DEFAULT_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_VAULT_ENTRIES = 10_000;

function parsePositiveMsEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 60_000) return fallback;
  return parsed;
}

export function resolveVaultTtlConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
  persistentSecretConfigured = Boolean(
    env.VEXX_KEY_ENCRYPTION_SECRET && env.VEXX_KEY_ENCRYPTION_SECRET.trim().length >= 16
  )
): { sessionTtlMs: number; keyTtlMs: number; idleTtlMs: number } {
  const defaultSessionTtl = persistentSecretConfigured
    ? DEFAULT_PERSISTENT_SESSION_TTL_MS
    : DEFAULT_EPHEMERAL_SESSION_TTL_MS;
  return {
    sessionTtlMs: parsePositiveMsEnv(env.VEXX_SESSION_TTL_MS, defaultSessionTtl),
    keyTtlMs: parsePositiveMsEnv(env.VEXX_KEY_TTL_MS, DEFAULT_KEY_TTL_MS),
    idleTtlMs: parsePositiveMsEnv(env.VEXX_IDLE_TTL_MS, DEFAULT_IDLE_TTL_MS),
  };
}

export function createInitialStatus(): StoredKeyStatus {
  return {
    connectionState: 'untested',
    lastTestedAt: null,
    lastTestedModel: null,
    lastLatencyMs: null,
    lastError: null,
    quotaStatus: 'unknown',
    limitInfo: null,
  };
}

/**
 * Produce a safe masked representation without exposing the full key.
 */
export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 4)}••••••${trimmed.slice(-4)}`;
}

/**
 * Scrub any accidental secret occurrence from error strings before returning or logging.
 */
export function scrubSecret(text: string, secret?: string | null): string {
  let cleaned = String(text ?? '');
  if (secret && secret.trim().length >= 6) {
    cleaned = cleaned.split(secret.trim()).join('[REDACTED]');
  }
  // Redact generic Google API key shapes just in case
  cleaned = cleaned.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
  return cleaned;
}

/**
 * Validate Gemini API key format locally before hitting upstream.
 */
export function validateApiKeyInput(raw: unknown): { ok: true; key: string } | { ok: false; message: string } {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'API Key harus berupa teks yang valid.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: 'API Key tidak boleh kosong.' };
  }
  if (trimmed.length < 16 || trimmed.length > 256) {
    return { ok: false, message: 'Panjang API Key tidak valid. Pastikan Anda menyalin seluruh kunci dari Google AI Studio.' };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, message: 'API Key tidak boleh mengandung spasi atau baris baru.' };
  }
  return { ok: true, key: trimmed };
}

/**
 * Server-side AES-256-GCM encrypted per-user key vault + HMAC session token manager.
 * Secrets are never persisted in plaintext and never returned in full to clients.
 * When VEXX_KEY_ENCRYPTION_SECRET is unset, the vault stays strictly ephemeral in memory
 * so un-decryptable ciphertexts are never written to disk.
 */
export class EncryptedKeyVault {
  private readonly encryptionKey: Buffer;
  private readonly signingSecret: Buffer;
  private readonly entries = new Map<string, UserVaultEntry>();
  private readonly persistentSecretConfigured: boolean;
  private readonly persistence?: PersistenceAdapter<PersistedVaultSnapshot>;
  private readonly persistenceEnabled: boolean;
  private readonly sessionTtlMs: number;
  private readonly keyTtlMs: number;
  private readonly idleTtlMs: number;
  private readonly nowFn: () => number;

  constructor(envSecret?: string, options?: EncryptedKeyVaultOptions) {
    this.persistentSecretConfigured = Boolean(envSecret && envSecret.trim().length >= 16);
    const seed = this.persistentSecretConfigured
      ? envSecret!.trim()
      : crypto.randomBytes(32).toString('hex');

    // Derive separate sub-keys for encryption and session signing
    this.encryptionKey = crypto.createHash('sha256').update(`enc:${seed}`).digest();
    this.signingSecret = crypto.createHash('sha256').update(`sig:${seed}`).digest();

    this.nowFn = options?.now ?? (() => Date.now());
    this.sessionTtlMs =
      options?.sessionTtlMs && options.sessionTtlMs > 0
        ? options.sessionTtlMs
        : this.persistentSecretConfigured
          ? DEFAULT_PERSISTENT_SESSION_TTL_MS
          : DEFAULT_EPHEMERAL_SESSION_TTL_MS;
    this.keyTtlMs =
      options?.keyTtlMs && options.keyTtlMs > 0 ? options.keyTtlMs : DEFAULT_KEY_TTL_MS;
    this.idleTtlMs =
      options?.idleTtlMs && options.idleTtlMs > 0 ? options.idleTtlMs : DEFAULT_IDLE_TTL_MS;

    this.persistence = options?.persistence;
    // Only persist encrypted keys/sessions when the master secret is stable across restarts.
    this.persistenceEnabled = Boolean(this.persistentSecretConfigured && this.persistence);

    if (this.persistenceEnabled && this.persistence) {
      this.hydrateFromPersistence(this.persistence.load());
    }
  }

  private hydrateFromPersistence(snapshot: PersistedVaultSnapshot | null): void {
    if (!snapshot || !snapshot.entries || typeof snapshot.entries !== 'object') return;
    const now = this.nowFn();
    let droppedAny = false;

    for (const [userId, raw] of Object.entries(snapshot.entries)) {
      if (!userId || userId.length < 8 || !raw || typeof raw !== 'object') continue;
      const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : now;
      const lastAccessAt = Number.isFinite(raw.lastAccessAt) ? raw.lastAccessAt : createdAt;
      const expiresAt = Number.isFinite(raw.expiresAt)
        ? raw.expiresAt
        : createdAt + this.sessionTtlMs;

      if (expiresAt <= now || lastAccessAt < now - this.idleTtlMs) {
        droppedAny = true;
        continue;
      }

      let encryptedKey = raw.encryptedKey ?? null;
      if (encryptedKey) {
        const keyExp = Number.isFinite(encryptedKey.expiresAt)
          ? encryptedKey.expiresAt!
          : (encryptedKey.updatedAt || createdAt) + this.keyTtlMs;
        if (keyExp <= now) {
          encryptedKey = null;
          droppedAny = true;
        } else {
          encryptedKey = { ...encryptedKey, expiresAt: keyExp };
        }
      }

      this.entries.set(userId, {
        encryptedKey,
        status: raw.status ? { ...createInitialStatus(), ...raw.status } : createInitialStatus(),
        createdAt,
        expiresAt,
        lastAccessAt,
        firebaseUid: typeof raw.firebaseUid === 'string' && raw.firebaseUid ? raw.firebaseUid : null,
      });
    }

    if (droppedAny) {
      this.persist();
    }
  }

  private persist(): void {
    if (!this.persistenceEnabled || !this.persistence) return;
    const entriesObj: Record<string, UserVaultEntry> = {};
    for (const [userId, entry] of this.entries.entries()) {
      entriesObj[userId] = entry;
    }
    this.persistence.save({ entries: entriesObj });
  }

  public isPersistentSecretConfigured(): boolean {
    return this.persistentSecretConfigured;
  }

  public getPersistenceMode(): 'persistent' | 'ephemeral' {
    return this.persistenceEnabled ? 'persistent' : 'ephemeral';
  }

  public getPersistenceWarning(): string | null {
    if (!this.persistentSecretConfigured) {
      return 'VEXX_KEY_ENCRYPTION_SECRET belum diset (minimal 16 karakter). API Key pengguna dan sesi bersifat sementara (non-persisten) dan akan terhapus saat server restart.';
    }
    if (!this.persistenceEnabled) {
      return 'Adapter penyimpanan persisten belum aktif. API Key pengguna hanya disimpan di memori server.';
    }
    return null;
  }

  public getStats(): {
    activeSessions: number;
    storedKeys: number;
    persistenceMode: 'persistent' | 'ephemeral';
    persistenceAdapter: string;
    persistentSecretConfigured: boolean;
    sessionTtlMs: number;
    keyTtlMs: number;
    idleTtlMs: number;
  } {
    let storedKeys = 0;
    for (const entry of this.entries.values()) {
      if (entry.encryptedKey) storedKeys += 1;
    }
    return {
      activeSessions: this.entries.size,
      storedKeys,
      persistenceMode: this.getPersistenceMode(),
      persistenceAdapter: this.persistenceEnabled && this.persistence ? this.persistence.kind : 'memory',
      persistentSecretConfigured: this.persistentSecretConfigured,
      sessionTtlMs: this.sessionTtlMs,
      keyTtlMs: this.keyTtlMs,
      idleTtlMs: this.idleTtlMs,
    };
  }

  public issueSessionToken(
    userId = crypto.randomUUID(),
    now = this.nowFn()
  ): { userId: string; token: string; expiresAt: number } {
    const expiresAt = now + this.sessionTtlMs;
    const payload = Buffer.from(JSON.stringify({ uid: userId, exp: expiresAt }), 'utf8').toString(
      'base64url'
    );
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(payload)
      .digest('base64url');

    const entry = this.getOrCreateEntry(userId, now);
    entry.expiresAt = expiresAt;
    entry.lastAccessAt = now;
    this.persist();

    return { userId, token: `${payload}.${sig}`, expiresAt };
  }

  public verifySessionToken(token: string | undefined | null, now = this.nowFn()): string | null {
    if (!token || typeof token !== 'string') return null;
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) return null;
    const payload = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    if (!payload || !sig) return null;

    const expected = crypto
      .createHmac('sha256', this.signingSecret)
      .update(payload)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    try {
      const decoded = Buffer.from(payload, 'base64url').toString('utf8');
      let userId: string | null = null;
      let tokenExp: number | null = null;

      if (decoded.startsWith('{')) {
        const parsed = JSON.parse(decoded) as { uid?: unknown; exp?: unknown };
        if (typeof parsed.uid === 'string' && parsed.uid.length >= 8) {
          userId = parsed.uid;
        }
        if (typeof parsed.exp === 'number' && Number.isFinite(parsed.exp)) {
          tokenExp = parsed.exp;
        } else {
          return null;
        }
      } else if (decoded.length >= 8) {
        // Legacy format fallback: raw userId string signed by HMAC
        userId = decoded;
      }

      if (!userId) return null;
      if (tokenExp !== null && tokenExp <= now) return null;

      const entry = this.entries.get(userId);
      if (entry && entry.expiresAt <= now) {
        this.entries.delete(userId);
        this.persist();
        return null;
      }

      return userId;
    } catch {
      return null;
    }
  }

  private getOrCreateEntry(userId: string, now = this.nowFn()): UserVaultEntry {
    let entry = this.entries.get(userId);
    if (entry && entry.expiresAt <= now) {
      this.entries.delete(userId);
      entry = undefined;
    }

    if (!entry) {
      if (this.entries.size >= MAX_VAULT_ENTRIES) {
        this.pruneExpired(this.idleTtlMs, now);
        if (this.entries.size >= MAX_VAULT_ENTRIES) {
          const oldestKey = this.entries.keys().next().value;
          if (oldestKey) this.entries.delete(oldestKey);
        }
      }
      entry = {
        encryptedKey: null,
        status: createInitialStatus(),
        createdAt: now,
        expiresAt: now + this.sessionTtlMs,
        lastAccessAt: now,
        firebaseUid: null,
      };
      this.entries.set(userId, entry);
    } else {
      entry.lastAccessAt = now;
    }
    return entry;
  }

  public markSessionAuthenticated(userId: string, firebaseUid: string, now = this.nowFn()): void {
    const cleanUid = firebaseUid.trim();
    if (!userId || !cleanUid) return;
    const entry = this.getOrCreateEntry(userId, now);
    if (entry.firebaseUid !== cleanUid) {
      entry.firebaseUid = cleanUid;
      this.persist();
    }
  }

  public getAuthenticatedFirebaseUid(userId: string, now = this.nowFn()): string | null {
    const entry = this.entries.get(userId);
    if (!entry || entry.expiresAt <= now) return null;
    return entry.firebaseUid ?? null;
  }

  public setUserKey(userId: string, rawApiKey: string, now = this.nowFn()): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(rawApiKey, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const maskedKey = maskApiKey(rawApiKey);

    const entry = this.getOrCreateEntry(userId, now);
    entry.encryptedKey = {
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: encrypted.toString('base64'),
      maskedKey,
      updatedAt: now,
      expiresAt: now + this.keyTtlMs,
    };
    this.persist();
    return maskedKey;
  }

  public getUserKey(userId: string, now = this.nowFn()): string | null {
    const entry = this.entries.get(userId);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.entries.delete(userId);
      this.persist();
      return null;
    }
    if (!entry.encryptedKey) return null;
    if (
      typeof entry.encryptedKey.expiresAt === 'number' &&
      entry.encryptedKey.expiresAt <= now
    ) {
      entry.encryptedKey = null;
      entry.status = createInitialStatus();
      this.persist();
      return null;
    }
    entry.lastAccessAt = now;
    try {
      const iv = Buffer.from(entry.encryptedKey.iv, 'base64');
      const tag = Buffer.from(entry.encryptedKey.tag, 'base64');
      const ciphertext = Buffer.from(entry.encryptedKey.ciphertext, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      return null;
    }
  }

  public getMaskedUserKey(userId: string, now = this.nowFn()): string | null {
    const entry = this.entries.get(userId);
    if (!entry || entry.expiresAt <= now || !entry.encryptedKey) return null;
    if (
      typeof entry.encryptedKey.expiresAt === 'number' &&
      entry.encryptedKey.expiresAt <= now
    ) {
      return null;
    }
    return entry.encryptedKey.maskedKey;
  }

  public getUserKeyUpdatedAt(userId: string, now = this.nowFn()): number | null {
    const entry = this.entries.get(userId);
    if (!entry || entry.expiresAt <= now || !entry.encryptedKey) return null;
    if (
      typeof entry.encryptedKey.expiresAt === 'number' &&
      entry.encryptedKey.expiresAt <= now
    ) {
      return null;
    }
    return entry.encryptedKey.updatedAt;
  }

  public getUserKeyExpiresAt(userId: string, now = this.nowFn()): number | null {
    const entry = this.entries.get(userId);
    if (!entry || entry.expiresAt <= now || !entry.encryptedKey) return null;
    const exp = entry.encryptedKey.expiresAt ?? null;
    if (exp !== null && exp <= now) return null;
    return exp;
  }

  public deleteUserKey(userId: string): boolean {
    const entry = this.entries.get(userId);
    if (!entry) return false;
    const hadKey = entry.encryptedKey !== null;
    entry.encryptedKey = null;
    entry.status = createInitialStatus();
    if (hadKey) {
      this.persist();
    }
    return hadKey;
  }

  public getStatus(userId: string, now = this.nowFn()): StoredKeyStatus {
    return this.getOrCreateEntry(userId, now).status;
  }

  public updateStatus(userId: string, patch: Partial<StoredKeyStatus>, now = this.nowFn()): StoredKeyStatus {
    const entry = this.getOrCreateEntry(userId, now);
    entry.status = {
      ...entry.status,
      ...patch,
    };
    this.persist();
    return entry.status;
  }

  /**
   * Drop expired sessions (explicit expiresAt or idle beyond maxIdleMs)
   * and individually expired keys. Persists when entries are changed.
   */
  public pruneExpired(maxIdleMs = this.idleTtlMs, now = this.nowFn()): number {
    const idleCutoff = now - maxIdleMs;
    let changed = 0;

    for (const [userId, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now || entry.lastAccessAt < idleCutoff) {
        this.entries.delete(userId);
        changed += 1;
        continue;
      }
      if (
        entry.encryptedKey &&
        typeof entry.encryptedKey.expiresAt === 'number' &&
        entry.encryptedKey.expiresAt <= now
      ) {
        entry.encryptedKey = null;
        entry.status = createInitialStatus();
        changed += 1;
      }
    }

    if (changed > 0) {
      this.persist();
    }
    return changed;
  }
}

