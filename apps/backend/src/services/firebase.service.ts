import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';

export interface VerifiedFirebaseUser {
  uid: string;
  phoneNumber?: string;
  email?: string;
}

export interface FirebaseVerifier {
  verifyIdToken(idToken: string): Promise<VerifiedFirebaseUser>;
}

function ensureFirebaseApp(): void {
  if (getApps().length > 0) return;

  if (
    !env.FIREBASE_PROJECT_ID ||
    !env.FIREBASE_CLIENT_EMAIL ||
    !env.FIREBASE_PRIVATE_KEY
  ) {
    throw new AppError(
      'Firebase Admin credentials are not configured on the server.',
      500,
      'FIREBASE_NOT_CONFIGURED',
    );
  }

  initializeApp({
    credential: cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    }),
  });
}

class FirebaseAdminVerifier implements FirebaseVerifier {
  async verifyIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
    ensureFirebaseApp();
    try {
      const decoded = await getAuth().verifyIdToken(idToken, true);
      return {
        uid: decoded.uid,
        phoneNumber: decoded.phone_number,
        email: decoded.email,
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
