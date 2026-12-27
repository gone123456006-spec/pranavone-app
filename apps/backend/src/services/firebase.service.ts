import { type App, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';

export interface VerifiedFirebaseUser {
  uid: string;
  phoneNumber?: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  picture?: string;
}

export interface FirebaseVerifier {
  verifyIdToken(idToken: string): Promise<VerifiedFirebaseUser>;
}

function normalizePrivateKey(raw?: string): string {
  if (!raw) return '';
  let key = raw.trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n').trim();
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    env.FIREBASE_PROJECT_ID &&
      env.FIREBASE_CLIENT_EMAIL &&
      env.FIREBASE_PRIVATE_KEY,
  );
}

/**
 * Single shared Firebase Admin app (Auth, FCM, Storage).
 * Credentials come only from server env vars and never leave the backend.
 */
export function getFirebaseApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;

  if (!isFirebaseConfigured()) {
    throw new AppError(
      'Firebase Admin credentials are not configured on the server.',
      500,
      'FIREBASE_NOT_CONFIGURED',
    );
  }

  return initializeApp({
    credential: cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: normalizePrivateKey(env.FIREBASE_PRIVATE_KEY),
    }),
    ...(env.FIREBASE_STORAGE_BUCKET
      ? { storageBucket: env.FIREBASE_STORAGE_BUCKET }
      : {}),
  });
}

class FirebaseAdminVerifier implements FirebaseVerifier {
  async verifyIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
    const app = getFirebaseApp();
    try {
      // checkRevoked=true rejects tokens for disabled/revoked Firebase users
      const decoded = await getAuth(app).verifyIdToken(idToken, true);
      return {
        uid: decoded.uid,
        phoneNumber: decoded.phone_number,
        email: decoded.email,
        emailVerified: Boolean(decoded.email_verified),
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
        picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
      };
    } catch {
      throw new AppError(
        'Invalid or expired Firebase ID token.',
        401,
        'INVALID_FIREBASE_TOKEN',
      );
    }
  }
}

export const firebaseVerifier: FirebaseVerifier = new FirebaseAdminVerifier();
