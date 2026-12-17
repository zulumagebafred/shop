import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { sha256Hex } from '../utils/hash';

const PRIMARY_OWNER_EMAIL_HASH =
  '9f9b2c72f5e513087cb580c0a6a015654358d1d59af2a94ba519457cf3319ecc';

const AUTHORIZED_ADMIN_EMAIL_HASHES: readonly string[] = [
  PRIMARY_OWNER_EMAIL_HASH,
  '9f0173b593e519fce62ecce9daaf062f40b57770b75aa3198e655622c9395810',
  '7647b4704d123886f649026ab33e921d456b9069eee4be6b3981dd4902931b07', // ncedilekhoza@aurahutco.com
  'd973702debd045e0b57eeae997d040d90845a11c98cbdc33264812a9196833c8', // nothando@aurahutco.com
];

export function isPrimaryOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return sha256Hex(normalized) === PRIMARY_OWNER_EMAIL_HASH;
}

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return AUTHORIZED_ADMIN_EMAIL_HASHES.includes(sha256Hex(normalized));
}

const app = initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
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

export const db: Firestore = createFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface StaffAuthProvisionResult {
  status: 'created' | 'linked' | 'already-exists';
  uid: string;
  verificationEmailSent: boolean;
}

/**
 * Creates a Firebase Email/Password account for a newly added staff member using
 * an isolated, in-memory secondary Firebase app instance so the signed-in Store
 * Owner's primary session is never interrupted. Returns the staff account's UID
 * so Firestore rules can bind direct login without requiring an email inbox.
 * If the email is already registered and the password matches, returns status 'linked'
 * along with its UID so existing staff accounts can be bound for direct login too.
 */
export async function provisionStaffAuthAccount(
  email: string,
  password: string,
  displayName: string
): Promise<StaffAuthProvisionResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter a valid staff email address.');
  }
  if (password.length < 6) {
    throw new Error('Temporary password must be at least 6 characters.');
  }

  const secondaryName = `staff-provision-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    await setPersistence(secondaryAuth, inMemoryPersistence);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, password);
    const cleanName = displayName.trim().slice(0, 120);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
    let verificationEmailSent = false;
    try {
      await sendEmailVerification(cred.user);
      verificationEmailSent = true;
    } catch {
      verificationEmailSent = false;
    }
    return { status: 'created', uid: cred.user.uid, verificationEmailSent };
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    if (code === 'auth/email-already-in-use') {
      try {
        const existingCred = await signInWithEmailAndPassword(
          secondaryAuth,
          cleanEmail,
          password
        );
        return {
          status: 'linked',
          uid: existingCred.user.uid,
          verificationEmailSent: false,
        };
      } catch {
        return { status: 'already-exists', uid: '', verificationEmailSent: false };
      }
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Email/Password sign-in is disabled in Firebase Console. Enable "Email/Password" under Authentication -> Sign-in method, or have the staff member use Continue with Google.'
      );
    }
    if (code === 'auth/weak-password') {
      throw new Error('Password is too weak. Use at least 6 characters.');
    }
    if (code === 'auth/invalid-email') {
      throw new Error('Enter a valid email address for this staff member.');
    }
    throw error;
  } finally {
    await signOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ? '[redacted]' : null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const CONNECTION_CHECK_SESSION_KEY = 'aurahut_conn_checked_v1';

async function testConnection() {
  try {
    if (
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(CONNECTION_CHECK_SESSION_KEY)
    ) {
      return;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(CONNECTION_CHECK_SESSION_KEY, '1');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
