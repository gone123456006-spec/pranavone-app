import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

const ACCESS_TOKEN_KEY = 'pranavone_access_token';
const REFRESH_TOKEN_KEY = 'pranavone_refresh_token';
const USER_KEY = 'pranavone_auth_user';
const PROFILE_KEY = 'pranavone_auth_profile';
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
  if (Platform.OS === 'web') {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota errors
    }
    return;
  }
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Ignore secure store errors on unsupported runtimes
  }
}

async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore
  }
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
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
    const [accessToken, refreshToken, rawUser, rawProfile, existingDeviceId] =
      await Promise.all([
        readItem(ACCESS_TOKEN_KEY),
        readItem(REFRESH_TOKEN_KEY),
        readItem(USER_KEY),
        readItem(PROFILE_KEY),
        readItem(DEVICE_ID_KEY),
      ]);
    const user = safeJsonParse<AuthUser>(rawUser);
    const profile = safeJsonParse<AuthProfile>(rawProfile);
    let deviceId = existingDeviceId;
    if (!deviceId) {
      deviceId = `${Platform.OS}-${Device.modelName ?? 'device'}-${Date.now()}`;
      await writeItem(DEVICE_ID_KEY, deviceId);
    }
    set({
      isHydrated: true,
      accessToken,
      refreshToken,
      user: user?.id ? user : null,
      profile: profile?.userId ? profile : null,
      deviceId,
    });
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
    const nextProfile = profile !== undefined ? profile : get().profile;
    await Promise.all([
      writeItem(ACCESS_TOKEN_KEY, accessToken),
      writeItem(REFRESH_TOKEN_KEY, refreshToken),
      writeItem(USER_KEY, JSON.stringify(user)),
      nextProfile ? writeItem(PROFILE_KEY, JSON.stringify(nextProfile)) : Promise.resolve(),
    ]);
    set({
      accessToken,
      refreshToken,
      user,
      profile: nextProfile,
    });
  },

  setProfile: (profile, name) => {
    const currentUser = get().user;
    const nextUser = currentUser
      ? {
          ...currentUser,
          name: name ?? currentUser.name,
          profileCompleted: true,
        }
      : null;
    void writeItem(PROFILE_KEY, JSON.stringify(profile));
    if (nextUser) {
      void writeItem(USER_KEY, JSON.stringify(nextUser));
    }
    set({
      profile,
      user: nextUser,
    });
  },

  // ONLY invoked on explicit user-confirmed Logout, Logout All, or Delete Account.
  clearSession: async () => {
    await Promise.all([
      removeItem(ACCESS_TOKEN_KEY),
      removeItem(REFRESH_TOKEN_KEY),
      removeItem(USER_KEY),
      removeItem(PROFILE_KEY),
    ]);
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      profile: null,
    });
  },
}));
