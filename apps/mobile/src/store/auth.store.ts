import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

const ACCESS_TOKEN_KEY = 'pranavone_access_token';
const REFRESH_TOKEN_KEY = 'pranavone_refresh_token';
const DEVICE_ID_KEY = 'pranavone_device_id';

export interface AuthUser {
  id: string;
  phone?: string;
  name?: string;
  role: string;
  profileCompleted: boolean;
}

export interface AuthProfile {
  id: string;
  userId: string;
  name?: string;
  state?: string;
  educationLevel?: string;
  subjects: string[];
  bio?: string;
  avatarUrl?: string;
}

interface AuthState {
  isHydrated: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  deviceId: string | null;
  user: AuthUser | null;
  profile: AuthProfile | null;
  hydrate: () => Promise<void>;
  setTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  setSession: (payload: {
    accessToken: string;
    refreshToken: string;
    user: AuthUser;
    profile?: AuthProfile | null;
  }) => Promise<void>;
  setProfile: (profile: AuthProfile, name?: string) => void;
  clearSession: () => Promise<void>;
  getOrCreateDeviceId: () => Promise<string>;
}

async function readItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Ignore secure store errors on unsupported runtimes
  }
}

async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  isHydrated: false,
  accessToken: null,
  refreshToken: null,
  deviceId: null,
  user: null,
  profile: null,

  hydrate: async () => {
    const [accessToken, refreshToken, existingDeviceId] = await Promise.all([
      readItem(ACCESS_TOKEN_KEY),
      readItem(REFRESH_TOKEN_KEY),
      readItem(DEVICE_ID_KEY),
    ]);
    let deviceId = existingDeviceId;
    if (!deviceId) {
      deviceId = `${Platform.OS}-${Device.modelName ?? 'device'}-${Date.now()}`;
      await writeItem(DEVICE_ID_KEY, deviceId);
    }
    set({ isHydrated: true, accessToken, refreshToken, deviceId });
  },

  getOrCreateDeviceId: async () => {
    const current = get().deviceId;
    if (current) return current;
    const next = `${Platform.OS}-${Device.modelName ?? 'device'}-${Date.now()}`;
    await writeItem(DEVICE_ID_KEY, next);
    set({ deviceId: next });
    return next;
  },

  setTokens: async (accessToken, refreshToken) => {
    await Promise.all([
      writeItem(ACCESS_TOKEN_KEY, accessToken),
      writeItem(REFRESH_TOKEN_KEY, refreshToken),
    ]);
    set({ accessToken, refreshToken });
  },

  setSession: async ({ accessToken, refreshToken, user, profile }) => {
    await Promise.all([
      writeItem(ACCESS_TOKEN_KEY, accessToken),
      writeItem(REFRESH_TOKEN_KEY, refreshToken),
    ]);
    set({
      accessToken,
      refreshToken,
      user,
      profile: profile ?? get().profile,
    });
  },

  setProfile: (profile, name) => {
    const currentUser = get().user;
    set({
      profile,
      user: currentUser
        ? {
            ...currentUser,
            name: name ?? currentUser.name,
            profileCompleted: true,
          }
        : null,
    });
  },

  clearSession: async () => {
    await Promise.all([
      removeItem(ACCESS_TOKEN_KEY),
      removeItem(REFRESH_TOKEN_KEY),
    ]);
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      profile: null,
    });
  },
}));
