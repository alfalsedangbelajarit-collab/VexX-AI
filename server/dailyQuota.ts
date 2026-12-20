import crypto from 'crypto';
import type { PersistenceAdapter } from './vaultPersistence';

export interface ServerKeyDailyQuotaConfig {
  globalDailyLimit: number;
  userDailyLimit: number;
  anonDailyLimit: number;
}

export type DailyQuotaScope = 'server-daily-global' | 'server-daily-user' | 'server-daily-anon';

export interface DailyQuotaSnapshot {
  dayKey: string;
  resetAt: number; // epoch ms (next UTC midnight)
  callerLimit: number;
  callerUsed: number;
  callerRemaining: number;
  globalLimit: number;
  globalUsed: number;
  globalRemaining: number;
  effectiveLimit: number;
  effectiveRemaining: number;
  scope: DailyQuotaScope;
}

export interface DailyQuotaConsumeResult extends DailyQuotaSnapshot {
  allowed: boolean;
  blockedBy: 'none' | 'global' | 'user' | 'anon';
  retryAfterSeconds: number;
}

export interface PersistedDailyQuotaState {
  dayKey: string;
  globalCount: number;
  callerCounts: Record<string, number>;
}

const DEFAULT_GLOBAL_DAILY_LIMIT = 200;
const DEFAULT_USER_DAILY_LIMIT = 20;
const DEFAULT_ANON_DAILY_LIMIT = 5;
const MAX_TRACKED_CALLERS = 10_000;

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return parsed;
}

export function resolveDailyQuotaConfigFromEnv(
  env: Record<string, string | undefined> = process.env
): ServerKeyDailyQuotaConfig {
  return {
    globalDailyLimit: parsePositiveIntEnv(
      env.VEXX_SERVER_KEY_DAILY_GLOBAL_LIMIT,
      DEFAULT_GLOBAL_DAILY_LIMIT
    ),
    userDailyLimit: parsePositiveIntEnv(
      env.VEXX_SERVER_KEY_DAILY_USER_LIMIT,
      DEFAULT_USER_DAILY_LIMIT
    ),
    anonDailyLimit: parsePositiveIntEnv(
      env.VEXX_SERVER_KEY_DAILY_ANON_LIMIT,
      DEFAULT_ANON_DAILY_LIMIT
    ),
  };
}

export function getUtcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function getNextUtcMidnightMs(now = Date.now()): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

/**
 * Hash caller identifier (session id, firebase uid, or ip) before storing in memory/disk
 * so raw IP addresses and session IDs are never persisted in quota files.
 */
export function hashQuotaCallerId(rawId: string, isAuthenticated: boolean): string {
  const prefix = isAuthenticated ? 'u' : 'a';
  const digest = crypto.createHash('sha256').update(`${prefix}:${rawId}`).digest('hex').slice(0, 24);
  return `${prefix}:${digest}`;
}

/**
 * Tracks daily usage of the shared server GEMINI_API_KEY across restarts.
 * Users supplying their own Gemini API Key bypass this tracker completely.
 */
export class ServerKeyDailyQuotaTracker {
  private readonly config: ServerKeyDailyQuotaConfig;
  private readonly persistence?: PersistenceAdapter<PersistedDailyQuotaState>;
  private dayKey: string;
  private globalCount = 0;
  private callerCounts = new Map<string, number>();

  constructor(
    config?: Partial<ServerKeyDailyQuotaConfig>,
    persistence?: PersistenceAdapter<PersistedDailyQuotaState>,
    now = Date.now()
  ) {
    this.config = {
      globalDailyLimit:
        config?.globalDailyLimit && config.globalDailyLimit >= 1
          ? Math.floor(config.globalDailyLimit)
          : DEFAULT_GLOBAL_DAILY_LIMIT,
      userDailyLimit:
        config?.userDailyLimit && config.userDailyLimit >= 1
          ? Math.floor(config.userDailyLimit)
          : DEFAULT_USER_DAILY_LIMIT,
      anonDailyLimit:
        config?.anonDailyLimit && config.anonDailyLimit >= 1
          ? Math.floor(config.anonDailyLimit)
          : DEFAULT_ANON_DAILY_LIMIT,
    };
    this.persistence = persistence;
    this.dayKey = getUtcDayKey(now);

    const loaded = this.persistence?.load();
    if (loaded && loaded.dayKey === this.dayKey) {
      this.globalCount = Math.max(0, Number(loaded.globalCount) || 0);
      if (loaded.callerCounts && typeof loaded.callerCounts === 'object') {
        for (const [k, v] of Object.entries(loaded.callerCounts)) {
          const count = Math.max(0, Number(v) || 0);
          if (count > 0) this.callerCounts.set(k, count);
        }
      }
    }
  }

  public getConfig(): ServerKeyDailyQuotaConfig {
    return { ...this.config };
  }

  private rollDayIfNeeded(now: number): boolean {
    const currentDay = getUtcDayKey(now);
    if (currentDay !== this.dayKey) {
      this.dayKey = currentDay;
      this.globalCount = 0;
      this.callerCounts.clear();
      return true;
    }
    return false;
  }

  private persist(): void {
    if (!this.persistence) return;
    const callerCountsObj: Record<string, number> = {};
    for (const [k, v] of this.callerCounts.entries()) {
      callerCountsObj[k] = v;
    }
    this.persistence.save({
      dayKey: this.dayKey,
      globalCount: this.globalCount,
      callerCounts: callerCountsObj,
    });
  }

  private buildSnapshot(
    hashedCallerKey: string,
    isAuthenticated: boolean,
    now: number
  ): DailyQuotaSnapshot {
    const callerLimit = isAuthenticated ? this.config.userDailyLimit : this.config.anonDailyLimit;
    const callerUsed = this.callerCounts.get(hashedCallerKey) ?? 0;
    const callerRemaining = Math.max(0, callerLimit - callerUsed);
    const globalLimit = this.config.globalDailyLimit;
    const globalUsed = this.globalCount;
    const globalRemaining = Math.max(0, globalLimit - globalUsed);
    const resetAt = getNextUtcMidnightMs(now);

    const globalIsTighter = globalRemaining < callerRemaining;
    const effectiveLimit = globalIsTighter ? globalLimit : callerLimit;
    const effectiveRemaining = globalIsTighter ? globalRemaining : callerRemaining;
    const scope: DailyQuotaScope = globalIsTighter
      ? 'server-daily-global'
      : isAuthenticated
        ? 'server-daily-user'
        : 'server-daily-anon';

    return {
      dayKey: this.dayKey,
      resetAt,
      callerLimit,
      callerUsed,
      callerRemaining,
      globalLimit,
      globalUsed,
      globalRemaining,
      effectiveLimit,
      effectiveRemaining,
      scope,
    };
  }

  public peek(rawCallerId: string, isAuthenticated: boolean, now = Date.now()): DailyQuotaSnapshot {
    if (this.rollDayIfNeeded(now)) {
      this.persist();
    }
    const hashed = hashQuotaCallerId(rawCallerId, isAuthenticated);
    return this.buildSnapshot(hashed, isAuthenticated, now);
  }

  public consume(
    rawCallerId: string,
    isAuthenticated: boolean,
    now = Date.now()
  ): DailyQuotaConsumeResult {
    this.rollDayIfNeeded(now);
    const hashed = hashQuotaCallerId(rawCallerId, isAuthenticated);
    const before = this.buildSnapshot(hashed, isAuthenticated, now);
    const retryAfterSeconds = Math.max(1, Math.ceil((before.resetAt - now) / 1000));

    if (before.globalUsed >= before.globalLimit) {
      return {
        ...before,
        allowed: false,
        blockedBy: 'global',
        scope: 'server-daily-global',
        effectiveLimit: before.globalLimit,
        effectiveRemaining: 0,
        retryAfterSeconds,
      };
    }

    if (before.callerUsed >= before.callerLimit) {
      return {
        ...before,
        allowed: false,
        blockedBy: isAuthenticated ? 'user' : 'anon',
        scope: isAuthenticated ? 'server-daily-user' : 'server-daily-anon',
        effectiveLimit: before.callerLimit,
        effectiveRemaining: 0,
        retryAfterSeconds,
      };
    }

    if (!this.callerCounts.has(hashed) && this.callerCounts.size >= MAX_TRACKED_CALLERS) {
      const oldestKey = this.callerCounts.keys().next().value;
      if (oldestKey) this.callerCounts.delete(oldestKey);
    }

    this.globalCount += 1;
    this.callerCounts.set(hashed, before.callerUsed + 1);
    this.persist();

    const after = this.buildSnapshot(hashed, isAuthenticated, now);
    return {
      ...after,
      allowed: true,
      blockedBy: 'none',
      retryAfterSeconds: 0,
    };
  }
}
