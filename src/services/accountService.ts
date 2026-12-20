import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  FirestoreOfflineError,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isTransientOfflineError,
} from '../firebase';
import type { Conversation } from '../types/vexx';
import {
  cloudRecordToConversation,
  sanitizeConversationForCloud,
  sanitizeFirestoreId,
  type CloudConversationPayload,
} from '../utils/cloudSync';

export function isFirestoreOfflineError(error: unknown): boolean {
  return isTransientOfflineError(error);
}

function handleAccountFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string
): never {
  if (isTransientOfflineError(error)) {
    throw new FirestoreOfflineError(
      'Cloud Firestore sedang tidak dapat dijangkau sementara. Data tetap aman di penyimpanan lokal.',
      path
    );
  }
  handleFirestoreError(error, operationType, path);
}

export interface VerifiedAccountProfile {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoURL: string | null;
  provider: 'google.com' | 'password';
  googleAccountId: string | null;
  backendVerified: boolean;
}

export function extractGoogleAccountId(user: User): string | null {
  const googleInfo = user.providerData.find((p) => p.providerId === 'google.com');
  return googleInfo?.uid ?? null;
}

export function extractPrimaryProvider(user: User): 'google.com' | 'password' {
  return user.providerData.some((p) => p.providerId === 'google.com')
    ? 'google.com'
    : 'password';
}

export async function verifyIdTokenOnBackend(user: User): Promise<{
  verified: boolean;
  profile?: VerifiedAccountProfile;
  error?: string;
}> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ idToken }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      return { verified: false, error: data.message || `Verifikasi token gagal (${res.status}).` };
    }
    const data = (await res.json()) as {
      verified: boolean;
      user?: Omit<VerifiedAccountProfile, 'backendVerified'>;
    };
    if (data.verified && data.user) {
      return {
        verified: true,
        profile: { ...data.user, backendVerified: true },
      };
    }
    return { verified: false, error: 'Token tidak dapat diverifikasi oleh server.' };
  } catch {
    return { verified: false, error: 'Gagal menghubungi endpoint verifikasi akun.' };
  }
}

export async function ensureUserProfileDoc(user: User): Promise<void> {
  if (!user.emailVerified) return; // Firestore rules enforce email_verified == true
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (
    user.displayName?.trim() ||
    user.email?.split('@')[0] ||
    'Pengguna VexX'
  ).slice(0, 100);
  const email = (user.email || '').slice(0, 254);
  const photoURL =
    user.photoURL && user.photoURL.startsWith('https://')
      ? user.photoURL.slice(0, 512)
      : undefined;
  const googleAccountId = extractGoogleAccountId(user) ?? undefined;
  const provider = extractPrimaryProvider(user);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        email,
        provider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      if (googleAccountId) payload.googleAccountId = googleAccountId;
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) patch.photoURL = photoURL;
      if (googleAccountId) patch.googleAccountId = googleAccountId;
      await updateDoc(ref, patch);
    }
  } catch (error) {
    handleAccountFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loginWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = name.trim();
  if (cleanName) {
    await updateProfile(result.user, { displayName: cleanName.slice(0, 100) }).catch(() => {});
  }
  await sendEmailVerification(result.user).catch(() => {});
  return result.user;
}

export async function resendVerification(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function updateAccountDisplayName(user: User, newName: string): Promise<string> {
  const cleanName = newName.trim().slice(0, 100);
  if (!cleanName) {
    throw new Error('Nama pengguna tidak boleh kosong.');
  }
  await updateProfile(user, { displayName: cleanName });
  if (user.emailVerified) {
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleAccountFirestoreError(error, OperationType.UPDATE, path);
    }
  }
  return cleanName;
}

export async function changeAccountPassword(
  user: User,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!user.email) {
    throw new Error('Akun ini tidak menggunakan login email/kata sandi.');
  }
  if (newPassword.length < 6) {
    throw new Error('Kata sandi baru minimal 6 karakter.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function deleteUserAccount(user: User, currentPassword?: string): Promise<void> {
  const provider = extractPrimaryProvider(user);
  if (provider === 'password' && user.email && currentPassword) {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
  }

  // Delete cloud-synced conversations and profile doc first while still authenticated
  if (user.emailVerified) {
    try {
      const q = query(
        collection(db, 'users', user.uid, 'conversations'),
        where('ownerId', '==', user.uid),
        limit(50)
      );
      const snap = await getDocs(q);
      await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, 'users', user.uid)).catch(() => {});
    } catch {
      // Proceed to delete auth user even if cloud docs are empty
    }
  }

  await deleteUser(user);
}

export async function logoutAccount(): Promise<void> {
  await signOut(auth);
}

export async function fetchCloudConversations(uid: string): Promise<Conversation[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      where('ownerId', '==', uid),
      orderBy('clientUpdatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      cloudRecordToConversation(d.data() as CloudConversationPayload)
    );
  } catch (error) {
    handleAccountFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCloudConversation(
  uid: string,
  conv: Conversation
): Promise<void> {
  const safeId = sanitizeFirestoreId(conv.id);
  const path = `users/${uid}/conversations/${safeId}`;
  const ref = doc(db, 'users', uid, 'conversations', safeId);
  const clean = sanitizeConversationForCloud(conv, uid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: clean.title,
        mode: clean.mode,
        pinned: Boolean(clean.pinned),
        model: clean.model,
        messages: clean.messages,
        clientUpdatedAt: clean.clientUpdatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleAccountFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleCloudConversationPin(
  uid: string,
  convId: string,
  pinned: boolean
): Promise<void> {
  const safeId = sanitizeFirestoreId(convId);
  const path = `users/${uid}/conversations/${safeId}`;
  const ref = doc(db, 'users', uid, 'conversations', safeId);
  try {
    await updateDoc(ref, {
      pinned: Boolean(pinned),
      clientUpdatedAt: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleAccountFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameCloudConversation(
  uid: string,
  convId: string,
  title: string
): Promise<void> {
  const safeId = sanitizeFirestoreId(convId);
  const path = `users/${uid}/conversations/${safeId}`;
  const ref = doc(db, 'users', uid, 'conversations', safeId);
  try {
    await updateDoc(ref, {
      title: (title.trim() || 'Percakapan Baru').slice(0, 120),
      clientUpdatedAt: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleAccountFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeCloudConversation(
  uid: string,
  convId: string
): Promise<void> {
  const safeId = sanitizeFirestoreId(convId);
  const path = `users/${uid}/conversations/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'conversations', safeId));
  } catch (error) {
    handleAccountFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.';
    case 'auth/cancelled-popup-request':
      return 'Permintaan login sebelumnya dibatalkan.';
    case 'auth/unauthorized-domain':
      return 'Domain ini belum diizinkan pada konfigurasi Firebase Authentication.';
    case 'auth/operation-not-allowed':
      return 'Metode Email/Password belum diaktifkan di Firebase Console. Gunakan Continue with Google atau aktifkan Email/Password di Firebase Console → Authentication → Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau kata sandi tidak cocok.';
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan masuk dengan akun tersebut.';
    case 'auth/weak-password':
      return 'Kata sandi minimal 6 karakter.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.';
    case 'auth/requires-recent-login':
      return 'Untuk keamanan, silakan masuk ulang lalu ulangi tindakan ini.';
    case 'auth/invalid-action-code':
      return 'Tautan verifikasi atau reset kata sandi tidak valid atau sudah kedaluwarsa.';
    default:
      return err instanceof Error ? err.message : 'Gagal memproses autentikasi akun.';
  }
}
