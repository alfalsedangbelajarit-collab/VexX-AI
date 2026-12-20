import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { verifyFirebaseIdTokenWithKeyResolver } from './firebaseTokenVerifier.ts';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function signTestJwt(payload: Record<string, unknown>, kid = 'test-kid'): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const body = b64url(JSON.stringify(payload));
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${body}`), privateKey);
  return `${header}.${body}.${b64url(signature)}`;
}

const projectId = 'vexx-test-project';
const now = Math.floor(Date.now() / 1000);

test('verifyFirebaseIdTokenWithKeyResolver accepts a valid signed Firebase ID token', async () => {
  const token = signTestJwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_google_123',
    iat: now - 10,
    exp: now + 3600,
    email: 'budi@example.com',
    email_verified: true,
    name: 'Budi Santoso',
    picture: 'https://lh3.googleusercontent.com/a/avatar',
    firebase: {
      sign_in_provider: 'google.com',
      identities: { 'google.com': ['10987654321'] },
    },
  });

  const verified = await verifyFirebaseIdTokenWithKeyResolver(
    token,
    projectId,
    async (kid) => (kid === 'test-kid' ? publicKey : null),
    now
  );

  assert.equal(verified.uid, 'uid_google_123');
  assert.equal(verified.email, 'budi@example.com');
  assert.equal(verified.emailVerified, true);
  assert.equal(verified.provider, 'google.com');
  assert.equal(verified.googleAccountId, '10987654321');
});

test('verifyFirebaseIdTokenWithKeyResolver rejects expired, wrong-aud, and tampered tokens', async () => {
  const expired = signTestJwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_1',
    iat: now - 7200,
    exp: now - 100,
  });
  await assert.rejects(
    () => verifyFirebaseIdTokenWithKeyResolver(expired, projectId, async () => publicKey, now),
    /kedaluwarsa/i
  );

  const wrongAud = signTestJwt({
    aud: 'other-project',
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_1',
    iat: now - 10,
    exp: now + 3600,
  });
  await assert.rejects(
    () => verifyFirebaseIdTokenWithKeyResolver(wrongAud, projectId, async () => publicKey, now),
    /Audience/i
  );

  const valid = signTestJwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid_1',
    iat: now - 10,
    exp: now + 3600,
  });
  const [h, , s] = valid.split('.');
  const tamperedPayload = b64url(
    JSON.stringify({
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_admin_spoof',
      iat: now - 10,
      exp: now + 3600,
    })
  );
  await assert.rejects(
    () =>
      verifyFirebaseIdTokenWithKeyResolver(
        `${h}.${tamperedPayload}.${s}`,
        projectId,
        async () => publicKey,
        now
      ),
    /Tanda tangan/i
  );
});
