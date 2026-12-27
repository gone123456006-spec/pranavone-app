import axios from 'axios';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { useRouter } from 'expo-router';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyStateIllustration } from '@/components/empty-state-illustration';
import { api } from '@/lib/api';
import { registerDevicePushToken, unregisterDevicePushToken } from '@/lib/push';
import { disconnectMobileSocket, getMobileSocket } from '@/lib/socket';
import { useCoursesStore } from '@/store/courses.store';
import {
  type AuthProfile,
  type AuthUser,
  useAuthStore,
} from '@/store/auth.store';

interface AuthContextValue {
  isBootstrapping: boolean;
  networkError: string | null;
  user: AuthUser | null;
  profile: AuthProfile | null;
  retryBootstrap: () => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const hydrate = useAuthStore((s) => s.hydrate);
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const bootstrapSession = useCallback(async () => {
    setIsBootstrapping(true);
    setNetworkError(null);

    await hydrate();
    const { accessToken, refreshToken } = useAuthStore.getState();

    if (!accessToken && !refreshToken) {
      setIsBootstrapping(false);
      return;
    }

    try {
      const res = await api.get('/me');
      const { user: fetchedUser, profile: fetchedProfile } = res.data.data as {
        user: AuthUser;
        profile: AuthProfile | null;
      };

      const latest = useAuthStore.getState();
      if (latest.accessToken && latest.refreshToken) {
        await setSession({
          accessToken: latest.accessToken,
          refreshToken: latest.refreshToken,
          user: fetchedUser,
          profile: fetchedProfile,
        });
      }

      void api
        .post('/devices/heartbeat', {
          appVersion: Constants.expoConfig?.version ?? '1.0.0',
          platform:
            Platform.OS === 'ios'
              ? 'ios'
              : Platform.OS === 'android'
                ? 'android'
                : 'web',
          deviceName: Device.modelName ?? Platform.OS,
        })
        .catch(() => {});

      void registerDevicePushToken();

      if (fetchedUser.profileCompleted) {
        router.replace({
          pathname: '/home',
          params: {
            name: fetchedUser.name ?? fetchedProfile?.name ?? 'Student',
            state: fetchedProfile?.state ?? '',
            educationLevel: fetchedProfile?.educationLevel ?? '',
            interests: fetchedProfile?.subjects?.join(', ') ?? '',
          },
        });
      } else {
        router.replace({
          pathname: '/create-profile',
          params: { identifier: fetchedUser.phone ?? '' },
        });
      }
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401 || status === 403) {
        await clearSession();
        router.replace('/login');
      } else {
        setNetworkError(
          'Unable to reach Pranavone servers. Check your connection and retry.',
        );
      }
    } finally {
      setIsBootstrapping(false);
    }
  }, [clearSession, hydrate, router, setSession]);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  // Real-time Admin Panel -> Mobile App catalog sync
  useEffect(() => {
    const socket = getMobileSocket();
    const handleCatalogUpdate = () => {
      void useCoursesStore.getState().syncCoursesFromBackend();
    };
    socket.on('catalog:updated', handleCatalogUpdate);
    return () => {
      socket.off('catalog:updated', handleCatalogUpdate);
    };
  }, [user?.id]);

  const logout = useCallback(async () => {
    void unregisterDevicePushToken();
    disconnectMobileSocket();
    void api.post('/auth/logout', {}, { timeout: 2500 }).catch(() => {});
    await clearSession();
    router.replace('/');
  }, [clearSession, router]);

  const logoutAll = useCallback(async () => {
    void api.post('/auth/logout-all', {}, { timeout: 2500 }).catch(() => {});
    await clearSession();
    router.replace('/');
  }, [clearSession, router]);

  const deleteAccount = useCallback(async () => {
    await api.delete('/profile/me');
    await clearSession();
    router.replace('/');
  }, [clearSession, router]);

  return (
    <AuthContext.Provider
      value={{
        isBootstrapping,
        networkError,
        user,
        profile,
        retryBootstrap: bootstrapSession,
        logout,
        logoutAll,
        deleteAccount,
      }}>
      {children}
      {networkError ? (
        <SafeAreaView
          style={[StyleSheet.absoluteFill, styles.recoveryScreen]}
          edges={['top', 'bottom']}>
          <View style={styles.recoveryCard}>
            <EmptyStateIllustration variant="server-error" size={184} />
            <Text style={styles.recoveryTitle}>Connection Unavailable</Text>
            <Text style={styles.recoveryText}>{networkError}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry connection"
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
              onPress={() => void bootstrapSession()}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      ) : null}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  recoveryScreen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  recoveryCard: {
    width: '100%',
    maxWidth: 360,
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    gap: 12,
    alignItems: 'center',
  },
  recoveryTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  recoveryText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 6,
    width: '100%',
    height: 46,
    borderRadius: 999,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    fontSize: 15.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.85,
  },
});
