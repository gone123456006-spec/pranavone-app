import * as Device from 'expo-device';
import { Platform, TurboModuleRegistry } from 'react-native';
import { api } from './api';

export const DEMO_PHONE_E164 = '+919999999999';

export function isNativeFirebaseAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  try {
    return TurboModuleRegistry.get('NativeRNFBTurboApp') != null;
  } catch {
    return false;
  }
}

export interface FirebaseLoginResponse {
  accessToken: string;
  refreshToken: string;
  isNewUser: boolean;
  profileCompleted: boolean;
  user: {
    id: string;
    phone?: string;
    name?: string;
    role: 'student' | 'teacher' | 'admin';
    profileCompleted: boolean;
  };
}

interface PhoneAuthConfirmation {
  confirm: (verificationCode: string) => Promise<{
    user: { getIdToken: (forceRefresh?: boolean) => Promise<string> };
  } | null>;
}

// Keep the active Firebase PhoneAuth confirmation in memory between login.tsx -> otp.tsx
let pendingConfirmation: PhoneAuthConfirmation | null = null;
let pendingPhone = '';

export function isDemoPhoneNumber(phone: string): boolean {
  return phone.replace(/\s+/g, '') === DEMO_PHONE_E164;
}

export function hasPendingFirebaseConfirmation(phone: string): boolean {
  return Boolean(
    pendingConfirmation && pendingPhone === phone.replace(/\s+/g, ''),
  );
}

export function clearPendingFirebaseConfirmation(): void {
  pendingConfirmation = null;
  pendingPhone = '';
}

/**
 * Triggers a real SMS OTP via Firebase Phone Authentication on native builds.
 * Throws a clear error if running in web or Expo Go without native modules.
 */
export async function sendFirebasePhoneOtp(phoneE164: string): Promise<void> {
  if (Platform.OS === 'web') {
    throw new Error('Real SMS OTP requires the Android or iOS app.');
  }
  if (!isNativeFirebaseAvailable()) {
    throw new Error(
      'Real SMS OTP requires a development build (not Expo Go). Use 9999999999 with OTP 123456 to test here.',
    );
  }
  const normalized = phoneE164.replace(/\s+/g, '');
  const { getAuth, signInWithPhoneNumber } = await import(
    '@react-native-firebase/auth'
  );
  const confirmation = (await signInWithPhoneNumber(
    getAuth(),
    normalized,
  )) as unknown as PhoneAuthConfirmation;

  pendingConfirmation = confirmation;
  pendingPhone = normalized;
}

/**
 * Confirms the 6-digit SMS OTP with Firebase and exchanges the resulting
 * Firebase ID token for backend-issued JWT access + rotating refresh tokens.
 */
export async function verifyFirebasePhoneOtp(
  code: string,
  deviceId: string,
): Promise<FirebaseLoginResponse> {
  if (!pendingConfirmation) {
    throw new Error('OTP session expired. Please request a new OTP.');
  }
  const credential = await pendingConfirmation.confirm(code);
  if (!credential?.user) {
    throw new Error('Invalid or expired OTP.');
  }
  const idToken = await credential.user.getIdToken(true);
  clearPendingFirebaseConfirmation();
  return exchangeFirebaseIdToken(idToken, deviceId);
}

/**
 * Exchanges a Firebase Phone Auth ID token (obtained after real SMS OTP verification)
 * for backend-issued JWT access + rotating refresh session tokens.
 */
export async function exchangeFirebaseIdToken(
  idToken: string,
  deviceId: string,
): Promise<FirebaseLoginResponse> {
  const res = await api.post('/auth/verify-firebase-token', {
    idToken,
    deviceId,
    deviceName: Device.modelName ?? Platform.OS,
    platform: Platform.OS,
  });
  return res.data.data as FirebaseLoginResponse;
}
