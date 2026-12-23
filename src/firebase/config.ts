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

const FIRESTORE_DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-acervosonoro-4e657262-c952-41d2-87bc-a41f086e27fe';

function initOfflineFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      FIRESTORE_DATABASE_ID
    );
  } catch {
    return getFirestore(app, FIRESTORE_DATABASE_ID);
  }
}

export const db = initOfflineFirestore();
export const auth = getAuth(app);
export const SCOPES = [
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/drive.file',
];

export const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true',
});

let cachedYouTubeAccessToken: string | null = null;
let cachedDriveAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedYouTubeAccessToken = null;
    cachedDriveAccessToken = null;
  }
});

export function prepareGoogleProvider(
  forceConsent = false,
  loginHint?: string | null
): void {
  const params: Record<string, string> = {
    include_granted_scopes: 'true',
  };
  if (forceConsent) {
    params.prompt = loginHint ? 'consent' : 'consent select_account';
  } else {
    params.prompt = loginHint ? 'none' : 'select_account';
  }
  if (loginHint) {
    params.login_hint = loginHint;
  }
  // Firebase popup auth works most reliably without prompt='none' across third-party iframes
  if (params.prompt === 'none') {
    params.prompt = 'select_account';
  }
  googleProvider.setCustomParameters(params);
}

export function extractGoogleAccessTokenFromResult(
  result: { user: User } | Parameters<typeof GoogleAuthProvider.credentialFromResult>[0]
): string | null {
  try {
    const credential = GoogleAuthProvider.credentialFromResult(
      result as Parameters<typeof GoogleAuthProvider.credentialFromResult>[0]
    );
    return credential?.accessToken || null;
  } catch {
    return null;
  }
}

export function setUnifiedGoogleToken(accessToken: string | null): void {
  cachedYouTubeAccessToken = accessToken;
  cachedDriveAccessToken = accessToken;
}

export function getCachedUnifiedGoogleToken(): string | null {
  return cachedDriveAccessToken || cachedYouTubeAccessToken;
}

export function clearAllGoogleTokens(): void {
  cachedYouTubeAccessToken = null;
  cachedDriveAccessToken = null;
}

export function getCachedYouTubeToken(): string | null {
  return cachedYouTubeAccessToken;
}

export function clearYouTubeToken(): void {
  cachedYouTubeAccessToken = null;
}

export function getCachedDriveToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveToken(): void {
  cachedDriveAccessToken = null;
}

export async function requestUnifiedGoogleAccessToken(
  forceConsent = false,
  loginHint?: string | null
): Promise<{ user: User; accessToken: string }> {
  const hint = loginHint ?? auth.currentUser?.email ?? null;
  prepareGoogleProvider(forceConsent, hint);
  const result = await signInWithPopup(auth, googleProvider);
  const accessToken = extractGoogleAccessTokenFromResult(result);
  if (!accessToken) {
    throw new Error('Não foi possível obter autorização da conta Google.');
  }
  setUnifiedGoogleToken(accessToken);
  return { user: result.user, accessToken };
}

export async function requestYouTubeAccessToken(
  forceConsent = false
): Promise<{ user: User; accessToken: string }> {
  return requestUnifiedGoogleAccessToken(forceConsent, auth.currentUser?.email ?? null);
}

export async function requestGoogleDriveAccessToken(
  forceConsent = false
): Promise<{ user: User; accessToken: string }> {
  return requestUnifiedGoogleAccessToken(forceConsent, auth.currentUser?.email ?? null);
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

export interface FirebaseAuthErrorInfo {
  code: string;
  title: string;
  message: string;
  domain?: string;
  isUnauthorizedDomain: boolean;
  isPopupClosed: boolean;
  isPopupBlocked: boolean;
  isNetworkError: boolean;
}

export function getFirebaseAuthErrorInfo(err: unknown): FirebaseAuthErrorInfo {
  const rawCode = (err as { code?: string })?.code;
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const code =
    rawCode ||
    (rawMsg.includes('auth/unauthorized-domain')
      ? 'auth/unauthorized-domain'
      : rawMsg.includes('auth/popup-blocked')
        ? 'auth/popup-blocked'
        : rawMsg.includes('auth/popup-closed-by-user')
          ? 'auth/popup-closed-by-user'
          : rawMsg.includes('auth/cancelled-popup-request')
            ? 'auth/cancelled-popup-request'
            : rawMsg.includes('auth/network-request-failed')
              ? 'auth/network-request-failed'
              : 'unknown');

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isInsideIframe = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      title: 'Domínio ainda não autorizado',
      message: `O endereço "${currentHost || 'atual'}" precisa estar na lista de Domínios autorizados do Firebase (projeto ${FIREBASE_PROJECT_ID} → Authentication → Settings → Authorized domains) para permitir o login com Google e a conexão com o YouTube.`,
      domain: currentHost || undefined,
      isUnauthorizedDomain: true,
      isPopupClosed: false,
      isPopupBlocked: false,
      isNetworkError: false,
    };
  }

  if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
    return {
      code,
      title: isInsideIframe ? 'Pop-up bloqueado na pré-visualização' : 'Pop-up bloqueado pelo navegador',
      message: isInsideIframe
        ? 'Seu navegador bloqueou a janela de login dentro da pré-visualização. Permita pop-ups ou abra o app diretamente em uma nova aba.'
        : 'Seu navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.',
      isUnauthorizedDomain: false,
      isPopupClosed: false,
      isPopupBlocked: true,
      isNetworkError: false,
    };
  }

  if (code === 'auth/popup-closed-by-user') {
    return {
      code,
      title: 'Janela fechada',
      message: 'Janela de login fechada antes de concluir.',
      isUnauthorizedDomain: false,
      isPopupClosed: true,
      isPopupBlocked: false,
      isNetworkError: false,
    };
  }

  if (code === 'auth/cancelled-popup-request') {
    return {
      code,
      title: 'Login em andamento',
      message: 'Aguarde a janela de login já aberta.',
      isUnauthorizedDomain: false,
      isPopupClosed: true,
      isPopupBlocked: false,
      isNetworkError: false,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      title: 'Login com Google desativado',
      message:
        'Ative o provedor Google em Firebase Console → Authentication → Sign-in method para liberar o login.',
      isUnauthorizedDomain: false,
      isPopupClosed: false,
      isPopupBlocked: false,
      isNetworkError: false,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      title: 'Sem conexão',
      message: 'Sem conexão para falar com o Google. Verifique sua internet e tente novamente.',
      isUnauthorizedDomain: false,
      isPopupClosed: false,
      isPopupBlocked: false,
      isNetworkError: true,
    };
  }

  if (code === 'auth/web-storage-unsupported') {
    return {
      code,
      title: 'Armazenamento bloqueado no navegador',
      message:
        'Desative o bloqueio de cookies de terceiros ou saia do modo anônimo para conseguir entrar com sua conta Google.',
      isUnauthorizedDomain: false,
      isPopupClosed: false,
      isPopupBlocked: false,
      isNetworkError: false,
    };
  }

  return {
    code,
    title: 'Erro ao conectar com Google',
    message: isInsideIframe
      ? 'Não foi possível abrir o login aqui dentro. Tente permitir pop-ups ou abrir o app diretamente no navegador.'
      : 'Não foi possível concluir a conexão com o Google agora. Tente novamente em instantes.',
    isUnauthorizedDomain: false,
    isPopupClosed: false,
    isPopupBlocked: false,
    isNetworkError: false,
  };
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
