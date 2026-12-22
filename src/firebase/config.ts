import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  waitForPendingWrites,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function initOfflineFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = initOfflineFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const SCOPES = ['https://www.googleapis.com/auth/youtube.force-ssl'];

const youtubeGoogleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  youtubeGoogleProvider.addScope(scope);
}

let cachedYouTubeAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedYouTubeAccessToken = null;
  }
});

export function getCachedYouTubeToken(): string | null {
  return cachedYouTubeAccessToken;
}

export function clearYouTubeToken(): void {
  cachedYouTubeAccessToken = null;
}

export async function requestYouTubeAccessToken(
  forceConsent = false
): Promise<{ user: User; accessToken: string }> {
  if (forceConsent) {
    youtubeGoogleProvider.setCustomParameters({ prompt: 'consent select_account' });
  } else {
    youtubeGoogleProvider.setCustomParameters({ prompt: 'select_account' });
  }
  const result = await signInWithPopup(auth, youtubeGoogleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Não foi possível obter autorização do YouTube.');
  }
  cachedYouTubeAccessToken = credential.accessToken;
  return { user: result.user, accessToken: credential.accessToken };
}

export async function flushCloudSync(timeoutMs = 8000): Promise<'synced' | 'offline'> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'offline';
  }
  try {
    await enableNetwork(db);
    await Promise.race([
      waitForPendingWrites(db),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('sync_timeout')), timeoutMs)
      ),
    ]);
    return 'synced';
  } catch {
    return 'offline';
  }
}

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

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore operando em modo offline com cache local.');
    }
  }
}

testConnection();
