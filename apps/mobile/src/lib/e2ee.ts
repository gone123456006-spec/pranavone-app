import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

function getUserKeySlot(userId: string): string {
  return `pranavone_e2ee_secret_${userId}`;
}

export async function getOrCreateUserE2eeSecret(userId: string): Promise<string> {
  const slot = getUserKeySlot(userId);
  if (Platform.OS !== 'web') {
    const existing = await SecureStore.getItemAsync(slot);
    if (existing) return existing;
  }

  const randomBytes = new Uint8Array(32);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < randomBytes.length; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }

  const hex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  if (Platform.OS !== 'web') {
    await SecureStore.setItemAsync(slot, hex);
  }
  return hex;
}

export async function clearUserE2eeSecret(userId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  await SecureStore.deleteItemAsync(getUserKeySlot(userId)).catch(() => {});
}
