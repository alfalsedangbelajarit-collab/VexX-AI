import crypto from 'node:crypto';

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoURL: string | null;
  provider: string;
  googleAccountId: string | null;
}

interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}

const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let cachedKeys: Map<string, crypto.KeyObject> = new Map();
let cacheExpiresAt = 0;

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 3600;
  const val = Number(match[1]);
  return Number.isFinite(val) && val > 60 ? Math.min(val, 21_600) : 3600;
}

async function fetchGoogleSecureTokenKeys(forceRefresh = false): Promise<Map<string, crypto.KeyObject>> {
  const now = Date.now();
  if (!forceRefresh && cachedKeys.size > 0 && now < cacheExpiresAt) {
    return cachedKeys;
  }

  const res = await fetch(JWKS_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    throw new Error(`Unable to fetch Google public keys (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as { keys?: JwkKey[] };
  if (!Array.isArray(json?.keys) || json.keys.length === 0) {
    throw new Error('Invalid Google JWKS response.');
  }

  const next = new Map<string, crypto.KeyObject>();
  for (const jwk of json.keys) {
    if (!jwk?.kid || jwk.kty !== 'RSA' || !jwk.n || !jwk.e) continue;
    const keyObj = crypto.createPublicKey({
      key: { kty: 'RSA', n: jwk.n, e: jwk.e },
      format: 'jwk',
    });
    next.set(jwk.kid, keyObj);
  }

  cachedKeys = next;
  cacheExpiresAt = now + parseMaxAgeSeconds(res.headers.get('cache-control')) * 1000;
  return cachedKeys;
}

export async function verifyFirebaseIdTokenWithKeyResolver(
  idToken: string,
  expectedProjectId: string,
  resolvePublicKey: (kid: string) => Promise<crypto.KeyObject | null>,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<VerifiedFirebaseIdentity> {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Token autentikasi tidak boleh kosong.');
  }
  const parts = idToken.trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Format ID Token tidak valid.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;

  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new Error('ID Token tidak dapat dibaca.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Algoritma atau key ID token tidak valid.');
  }

  const pubKey = await resolvePublicKey(header.kid);
  if (!pubKey) {
    throw new Error('Kunci publik untuk memverifikasi token tidak ditemukan.');
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = base64UrlDecode(sigB64);
  const validSig = crypto.verify('RSA-SHA256', signingInput, pubKey, signature);
  if (!validSig) {
    throw new Error('Tanda tangan ID Token tidak valid.');
  }

  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;
  const aud = String(payload.aud ?? '');
  const iss = String(payload.iss ?? '');
  const sub = String(payload.sub ?? '').trim();
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);

  if (aud !== expectedProjectId) {
    throw new Error('Audience ID Token tidak sesuai proyek VexX AI.');
  }
  if (iss !== expectedIssuer) {
    throw new Error('Issuer ID Token tidak valid.');
  }
  if (!sub || sub.length > 128) {
    throw new Error('Subject UID pada ID Token tidak valid.');
  }
  if (!Number.isFinite(exp) || exp <= nowSec) {
    throw new Error('ID Token sudah kedaluwarsa. Silakan login kembali.');
  }
  if (!Number.isFinite(iat) || iat > nowSec + 300) {
    throw new Error('Waktu terbit ID Token tidak valid.');
  }

  const firebaseClaims = (payload.firebase ?? {}) as {
    sign_in_provider?: string;
    identities?: Record<string, unknown>;
  };
  const provider =
    typeof firebaseClaims.sign_in_provider === 'string'
      ? firebaseClaims.sign_in_provider
      : 'password';
  const googleIds = firebaseClaims.identities?.['google.com'];
  const googleAccountId =
    Array.isArray(googleIds) && typeof googleIds[0] === 'string' ? googleIds[0] : null;

  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  const emailVerified = payload.email_verified === true;
  const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
  const displayName = rawName || (email ? email.split('@')[0] : 'Pengguna VexX');
  const photoURL =
    typeof payload.picture === 'string' && payload.picture.startsWith('https://')
      ? payload.picture.slice(0, 512)
      : null;

  return {
    uid: sub,
    email,
    emailVerified,
    displayName: displayName.slice(0, 100),
    photoURL,
    provider,
    googleAccountId,
  };
}

export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<VerifiedFirebaseIdentity> {
  return verifyFirebaseIdTokenWithKeyResolver(idToken, expectedProjectId, async (kid) => {
    const keys = await fetchGoogleSecureTokenKeys(false);
    const hit = keys.get(kid);
    if (hit) return hit;
    const refreshed = await fetchGoogleSecureTokenKeys(true);
    return refreshed.get(kid) ?? null;
  });
}
