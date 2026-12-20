import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ServerKeyDailyQuotaTracker,
  getNextUtcMidnightMs,
  getUtcDayKey,
  hashQuotaCallerId,
  resolveDailyQuotaConfigFromEnv,
} from './dailyQuota';
import { AtomicJsonFileAdapter, type PersistenceAdapter } from './vaultPersistence';
import type { PersistedDailyQuotaState } from './dailyQuota';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('resolveDailyQuotaConfigFromEnv reads valid env overrides and falls back safely', () => {
  const defaults = resolveDailyQuotaConfigFromEnv({});
  assert.equal(defaults.globalDailyLimit, 200);
  assert.equal(defaults.userDailyLimit, 20);
  assert.equal(defaults.anonDailyLimit, 5);

  const custom = resolveDailyQuotaConfigFromEnv({
    VEXX_SERVER_KEY_DAILY_GLOBAL_LIMIT: '50',
    VEXX_SERVER_KEY_DAILY_USER_LIMIT: '10',
    VEXX_SERVER_KEY_DAILY_ANON_LIMIT: '2',
  });
  assert.equal(custom.globalDailyLimit, 50);
  assert.equal(custom.userDailyLimit, 10);
  assert.equal(custom.anonDailyLimit, 2);

  const invalid = resolveDailyQuotaConfigFromEnv({
    VEXX_SERVER_KEY_DAILY_GLOBAL_LIMIT: '0',
    VEXX_SERVER_KEY_DAILY_USER_LIMIT: '-3',
    VEXX_SERVER_KEY_DAILY_ANON_LIMIT: 'abc',
  });
  assert.equal(invalid.globalDailyLimit, 200);
  assert.equal(invalid.userDailyLimit, 20);
  assert.equal(invalid.anonDailyLimit, 5);
});

test('hashQuotaCallerId hides raw caller IDs and separates auth vs anon buckets', () => {
  const rawIp = '203.0.113.42';
  const anonHash = hashQuotaCallerId(rawIp, false);
  const userHash = hashQuotaCallerId(rawIp, true);
  assert.ok(!anonHash.includes(rawIp));
  assert.ok(!userHash.includes(rawIp));
  assert.notEqual(anonHash, userHash);
});

test('ServerKeyDailyQuotaTracker enforces anon, authenticated user, and global limits', () => {
  const baseTime = Date.UTC(2026, 11, 20, 12, 0, 0);
  const tracker = new ServerKeyDailyQuotaTracker(
    { globalDailyLimit: 5, userDailyLimit: 3, anonDailyLimit: 2 },
    undefined,
    baseTime
  );

  // Anonymous gets 2/day
  const a1 = tracker.consume('anon-1', false, baseTime);
  const a2 = tracker.consume('anon-1', false, baseTime);
  const a3 = tracker.consume('anon-1', false, baseTime);
  assert.equal(a1.allowed, true);
  assert.equal(a1.callerRemaining, 1);
  assert.equal(a2.allowed, true);
  assert.equal(a2.callerRemaining, 0);
  assert.equal(a3.allowed, false);
  assert.equal(a3.blockedBy, 'anon');
  assert.equal(a3.scope, 'server-daily-anon');
  assert.ok(a3.retryAfterSeconds > 0);

  // Authenticated user gets 3/day independently (global now 2/5 -> 3 left)
  const u1 = tracker.consume('uid-1', true, baseTime);
  const u2 = tracker.consume('uid-1', true, baseTime);
  const u3 = tracker.consume('uid-1', true, baseTime);
  assert.equal(u1.allowed, true);
  assert.equal(u2.allowed, true);
  assert.equal(u3.allowed, true);
  assert.equal(u3.globalRemaining, 0);

  // Another authenticated user hits global limit
  const uOther = tracker.consume('uid-2', true, baseTime);
  assert.equal(uOther.allowed, false);
  assert.equal(uOther.blockedBy, 'global');
  assert.equal(uOther.scope, 'server-daily-global');

  // Next UTC day resets counters automatically
  const nextDay = getNextUtcMidnightMs(baseTime) + 1000;
  assert.notEqual(getUtcDayKey(baseTime), getUtcDayKey(nextDay));
  const afterReset = tracker.consume('anon-1', false, nextDay);
  assert.equal(afterReset.allowed, true);
  assert.equal(afterReset.globalUsed, 1);
  assert.equal(afterReset.callerUsed, 1);
});

test('ServerKeyDailyQuotaTracker persists counters across instances without raw IDs on disk', () => {
  const dir = makeTempDir('vexx-quota-test-');
  try {
    const adapter: PersistenceAdapter<PersistedDailyQuotaState> = new AtomicJsonFileAdapter({
      dataDir: dir,
      fileName: 'vexx-quota.json',
      version: 1,
    });
    const baseTime = Date.UTC(2026, 11, 20, 8, 0, 0);
    const t1 = new ServerKeyDailyQuotaTracker(
      { globalDailyLimit: 10, userDailyLimit: 4, anonDailyLimit: 2 },
      adapter,
      baseTime
    );
    assert.equal(t1.consume('secret-session-abc', false, baseTime).allowed, true);

    const rawFile = fs.readFileSync(path.join(dir, 'vexx-quota.json'), 'utf8');
    assert.ok(!rawFile.includes('secret-session-abc'));

    // New tracker simulates server restart on the same UTC day
    const t2 = new ServerKeyDailyQuotaTracker(
      { globalDailyLimit: 10, userDailyLimit: 4, anonDailyLimit: 2 },
      adapter,
      baseTime + 60_000
    );
    const snap = t2.peek('secret-session-abc', false, baseTime + 60_000);
    assert.equal(snap.callerUsed, 1);
    assert.equal(snap.globalUsed, 1);
    assert.equal(snap.callerRemaining, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
