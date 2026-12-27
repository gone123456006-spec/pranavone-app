import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';
import { isNativeFirebaseAvailable } from './firebase-auth';

/**
 * Requests push notification permission on physical devices and registers the
 * real Firebase Cloud Messaging (FCM) token with the backend.
 * Only imports @react-native-firebase/messaging when the native binary includes it
 * (avoids crashing inside Expo Go).
 */
export async function registerDevicePushToken(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) return null;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('pranavone_default', {
        name: 'Pranavone Updates',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }
    if (finalStatus !== 'granted') return null;

    let tokenValue = '';

    if (isNativeFirebaseAvailable()) {
      const { getMessaging, getToken, requestPermission } = await import(
        '@react-native-firebase/messaging'
      );
      const messaging = getMessaging();
      await requestPermission(messaging);
      tokenValue = (await getToken(messaging))?.trim() ?? '';
    } else {
      // Expo Go does not include NativeRNFBTurboApp; skip remote FCM token registration cleanly
      return null;
    }

    if (!tokenValue) return null;

    await api.post('/devices/fcm-token', {
      fcmToken: tokenValue,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });

    return tokenValue;
  } catch {
    // Non-fatal: in-app notifications still work even if native push is unavailable
    return null;
  }
}

export async function unregisterDevicePushToken(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await api.delete('/devices/fcm-token', { timeout: 2500 });
  } catch {
    // Best-effort cleanup during logout
  }
}
