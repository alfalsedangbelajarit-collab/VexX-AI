import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EncryptedKeyVault,
  maskApiKey,
  scrubSecret,
  validateApiKeyInput,
  type PersistedVaultSnapshot,
} from './keyVault';
import { AtomicJsonFileAdapter } from './vaultPersistence';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('maskApiKey never exposes the full secret', () => {
  assert.equal(maskApiKey('AIzaSyD1234567890abcdefghXYZ9'), 'AIza••••••XYZ9');
  assert.equal(maskApiKey('short'), '••••••••');
  assert.equal(maskApiKey(''), '');
});

test('scrubSecret redacts literal keys and Google key shapes', () => {
  const sample = 'AIzaSyD1234567890abcdefgh12345';
  const cleaned = scrubSecret(`Invalid key: ${sample}`, sample);
  assert.ok(!cleaned.includes(sample));
  assert.ok(cleaned.includes('[REDACTED]'));

  const generic = scrubSecret('Leak AIzaSyA9999999999999999999999999');
  assert.ok(!generic.includes('9999999999999999999999999'));
  assert.ok(generic.includes('[REDACTED_KEY]'));
});

test('validateApiKeyInput catches empty, whitespace, and invalid length', () => {
  assert.equal(validateApiKeyInput('').ok, false);
  assert.equal(validateApiKeyInput('   ').ok, false);
  assert.equal(validateApiKeyInput('too-short').ok, false);
  assert.equal(validateApiKeyInput('AIzaSyD12345 67890123456').ok, false);
  assert.equal(validateApiKeyInput('AIzaSyD1234567890abcdefgh').ok, true);
});

test('EncryptedKeyVault encrypts per user, isolates sessions, and deletes cleanly', () => {
  const vault = new EncryptedKeyVault('test-server-encryption-secret-123456');
  const s1 = vault.issueSessionToken();
  const s2 = vault.issueSessionToken();

  assert.equal(vault.verifySessionToken(s1.token), s1.userId);
  assert.equal(vault.verifySessionToken(`${s1.token}tampered`), null);

  const keyA = 'AIzaSyAAAAAAAAAAAA111111111111';
  const keyB = 'AIzaSyBBBBBBBBBBBB222222222222';

  const maskedA = vault.setUserKey(s1.userId, keyA);
  vault.setUserKey(s2.userId, keyB);

  assert.equal(maskedA, 'AIza••••••1111');
  assert.equal(vault.getUserKey(s1.userId), keyA);
  assert.equal(vault.getUserKey(s2.userId), keyB);
  assert.notEqual(vault.getUserKey(s1.userId), vault.getUserKey(s2.userId));

  // Deleting user A key leaves user B completely untouched
  assert.equal(vault.deleteUserKey(s1.userId), true);
  assert.equal(vault.getUserKey(s1.userId), null);
  assert.equal(vault.getUserKey(s2.userId), keyB);
});

test('EncryptedKeyVault persists encrypted keys and sessions across restart when secret is configured', () => {
  const dir = makeTempDir('vexx-vault-test-');
  const secret = 'stable-server-secret-value-987654321';
  try {
    const adapter1 = new AtomicJsonFileAdapter<PersistedVaultSnapshot>({
      dataDir: dir,
      fileName: 'vexx-vault.json',
      version: 1,
    });
    const vault1 = new EncryptedKeyVault(secret, { persistence: adapter1 });
    assert.equal(vault1.getPersistenceMode(), 'persistent');
    assert.equal(vault1.getPersistenceWarning(), null);

    const session = vault1.issueSessionToken();
    const rawKey = 'AIzaSyPERSISTEDKEY1234567890ABCD';
    vault1.setUserKey(session.userId, rawKey);
    vault1.markSessionAuthenticated(session.userId, 'firebase-uid-123');

    // Never writes plaintext API key to disk
    const persistedRaw = fs.readFileSync(path.join(dir, 'vexx-vault.json'), 'utf8');
    assert.ok(!persistedRaw.includes(rawKey));

    // Simulate server restart
    const adapter2 = new AtomicJsonFileAdapter<PersistedVaultSnapshot>({
      dataDir: dir,
      fileName: 'vexx-vault.json',
      version: 1,
    });
    const vault2 = new EncryptedKeyVault(secret, { persistence: adapter2 });
    assert.equal(vault2.verifySessionToken(session.token), session.userId);
    assert.equal(vault2.getUserKey(session.userId), rawKey);
    assert.equal(vault2.getAuthenticatedFirebaseUid(session.userId), 'firebase-uid-123');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('EncryptedKeyVault stays ephemeral and warns when VEXX_KEY_ENCRYPTION_SECRET is unset', () => {
  const dir = makeTempDir('vexx-vault-ephemeral-');
  try {
    const adapter = new AtomicJsonFileAdapter<PersistedVaultSnapshot>({
      dataDir: dir,
      fileName: 'vexx-vault.json',
      version: 1,
    });
    const vault = new EncryptedKeyVault(undefined, { persistence: adapter });
    assert.equal(vault.getPersistenceMode(), 'ephemeral');
    assert.equal(vault.isPersistentSecretConfigured(), false);
    assert.ok(vault.getPersistenceWarning()?.includes('VEXX_KEY_ENCRYPTION_SECRET'));

    const session = vault.issueSessionToken();
    vault.setUserKey(session.userId, 'AIzaSyEPHEMERAL1234567890ABCDEF');
    assert.equal(fs.existsSync(path.join(dir, 'vexx-vault.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('EncryptedKeyVault enforces explicit session and key TTL expiration', () => {
  let fakeNow = 1_700_000_000_000;
  const vault = new EncryptedKeyVault('ttl-test-secret-0123456789abcdef', {
    sessionTtlMs: 10_000,
    keyTtlMs: 4_000,
    idleTtlMs: 8_000,
    now: () => fakeNow,
  });

  const session = vault.issueSessionToken();
  vault.setUserKey(session.userId, 'AIzaSyTTLKEY1234567890ABCDEFGHIJ');

  // Key expires after 4s while session token is still valid
  fakeNow += 5_000;
  assert.equal(vault.verifySessionToken(session.token), session.userId);
  assert.equal(vault.getUserKey(session.userId), null);
  assert.equal(vault.getMaskedUserKey(session.userId), null);

  // Session token expires after 10s
  fakeNow += 6_000;
  assert.equal(vault.verifySessionToken(session.token), null);
  assert.equal(vault.pruneExpired(), 1);
  assert.equal(vault.getStats().activeSessions, 0);
});

