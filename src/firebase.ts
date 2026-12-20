import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const firebaseProjectId = firebaseConfig.projectId;

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 30 },
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);

// Keep user session securely persisted across browser reloads
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Non-fatal fallback to default persistence
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export class FirestoreOfflineError extends Error {
  readonly code = 'unavailable';
  readonly path: string | null;

  constructor(message: string, path: string | null) {
    super(message);
    this.name = 'FirestoreOfflineError';
    this.path = path;
  }
}

export function isTransientOfflineError(error: unknown): boolean {
  if (error instanceof FirestoreOfflineError) return true;
  const code = (error as { code?: string })?.code ?? '';
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (code === 'unavailable' || code === 'deadline-exceeded') return true;
  if (
    message.includes('the client is offline') ||
    message.includes('could not reach cloud firestore backend') ||
    message.includes("backend didn't respond") ||
    message.includes('network-request-failed')
  ) {
    return true;
  }
  return false;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(attempt = 0) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    const message = error instanceof Error ? error.message : String(error);
    const isTransientOffline = isTransientOfflineError(error);

    if (isTransientOffline) {
      if (attempt < 1) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        return testConnection(attempt + 1);
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      console.warn(
        'Cloud Firestore sedang tidak dapat dijangkau sementara. VexX AI tetap berjalan menggunakan penyimpanan lokal (IndexedDB) hingga koneksi pulih.'
      );
      return;
    }

    // Permission-denied on the unauthenticated probe confirms Firestore is reachable and secured.
    if (code === 'permission-denied' || message.includes('Missing or insufficient permissions')) {
      return;
    }

    console.warn('Pemeriksaan koneksi Firestore:', message);
  }
}

void testConnection();
