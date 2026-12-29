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
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyStateIllustration } from '@/components/empty-state-illustration';
import { api, silentRefreshMobileTokens } from '@/lib/api';
import { registerDevicePushToken, unregisterDevicePushToken } from '@/lib/push';
import { disconnectMobileSocket, getMobileSocket } from '@/lib/socket';
import { useCoursesStore } from '@/store/courses.store';
import {
  destroyParkedMiniPlayer,
  useMiniPlayerStore,
} from '@/store/mini-player.store';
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
  const accessToken = useAuthStore((s) => s.accessToken);

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const navigateForUser = useCallback(
    (targetUser: AuthUser, targetProfile: AuthProfile | null) => {
      if (targetUser.profileCompleted) {
        router.replace({
          pathname: '/home',
          params: {
            name: targetUser.name ?? targetProfile?.name ?? 'Student',
            state: targetProfile?.state ?? '',
            educationLevel: targetProfile?.educationLevel ?? '',
            interests: targetProfile?.subjects?.join(', ') ?? '',
          },
        });
      } else {
        router.replace({
          pathname: '/create-profile',
          params: { identifier: targetUser.phone ?? '' },
        });
      }
    },
    [router],
  );

  const syncSessionWithServer = useCallback(
    async (navigateIfMissingLocalUser: boolean) => {
      const state = useAuthStore.getState();
      if (!state.accessToken && !state.refreshToken) return;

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
          .catch(() => { });

        void registerDevicePushToken();
        setNetworkError(null);

        if (navigateIfMissingLocalUser) {
          navigateForUser(fetchedUser, fetchedProfile);
        }
      } catch {
        // STRICT RULE: Never clear session or redirect to /login on any error
        // (offline, timeout, 401, 403, 5xx, or server restart).
        if (navigateIfMissingLocalUser && !useAuthStore.getState().user) {
          setNetworkError(
            'Unable to reach Pranavone servers. Check your connection and retry.',
          );
        }
      }
    },
    [navigateForUser, setSession],
  );

  const bootstrapSession = useCallback(async () => {
    setIsBootstrapping(true);
    setNetworkError(null);

    await hydrate();
    const {
      accessToken,
      refreshToken,
      user: cachedUser,
      profile: cachedProfile,
    } = useAuthStore.getState();

    if (!accessToken && !refreshToken) {
      setIsBootstrapping(false);
      return;
    }

    // Immediate offline-first restore: reopen straight into the user's account
    // even with no internet connection or while the backend is restarting.
    if (cachedUser) {
      navigateForUser(cachedUser, cachedProfile);
      setIsBootstrapping(false);
      void syncSessionWithServer(false);
      return;
    }

    await syncSessionWithServer(true);
    setIsBootstrapping(false);
  }, [hydrate, navigateForUser, syncSessionWithServer]);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  // Silent token renewal & profile sync on foreground resume and every 30 min
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      void useCoursesStore.getState().syncCoursesFromBackend(true);
      const st = useAuthStore.getState();
      if (!st.accessToken && !st.refreshToken) return;
      void silentRefreshMobileTokens().then(() => syncSessionWithServer(false));
    });

    const interval = setInterval(() => {
      const st = useAuthStore.getState();
      if (!st.accessToken && !st.refreshToken) return;
      void silentRefreshMobileTokens().then(() => syncSessionWithServer(false));
    }, 30 * 60 * 1000);

    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [syncSessionWithServer]);

  // Real-time Admin Panel -> Mobile App catalog & deletion sync
  useEffect(() => {
    const socket = getMobileSocket();
    const handleCourseDeleted = (payload?: { courseId?: string }) => {
      const cid = String(payload?.courseId ?? '').trim();
      if (cid) {
        useCoursesStore.getState().removeCourseLocally(cid);
        if (useMiniPlayerStore.getState().session?.courseId === cid) {
          destroyParkedMiniPlayer();
          useMiniPlayerStore.getState().closeMiniPlayer();
        }
      }
      void useCoursesStore.getState().syncCoursesFromBackend(true);
    };
    const handleLessonDeleted = (payload?: {
      courseId?: string;
      lessonId?: string;
    }) => {
      const cid = String(payload?.courseId ?? '').trim();
      const lid = String(payload?.lessonId ?? '').trim();
      if (lid) {
        useCoursesStore.getState().removeLessonLocally(cid, lid);
        if (useMiniPlayerStore.getState().session?.videoId === lid) {
          destroyParkedMiniPlayer();
          useMiniPlayerStore.getState().closeMiniPlayer();
        }
      }
      void useCoursesStore.getState().syncCoursesFromBackend(true);
    };
    const handleCatalogUpdate = () => {
      void useCoursesStore.getState().syncCoursesFromBackend(true);
    };
    const handleConnect = () => {
      void useCoursesStore.getState().syncCoursesFromBackend(true);
    };
    socket.on('course:deleted', handleCourseDeleted);
    socket.on('lesson:deleted', handleLessonDeleted);
    socket.on('catalog:updated', handleCatalogUpdate);
    socket.on('connect', handleConnect);
    return () => {
      socket.off('course:deleted', handleCourseDeleted);
      socket.off('lesson:deleted', handleLessonDeleted);
      socket.off('catalog:updated', handleCatalogUpdate);
      socket.off('connect', handleConnect);
    };
  }, [user?.id, accessToken]);

  const logout = useCallback(async () => {
    void unregisterDevicePushToken();
    disconnectMobileSocket();
    destroyParkedMiniPlayer();
    void api.post('/auth/logout', {}, { timeout: 2500 }).catch(() => { });
    await clearSession();
    router.replace('/');
  }, [clearSession, router]);

  const logoutAll = useCallback(async () => {
    destroyParkedMiniPlayer();
    void api.post('/auth/logout-all', {}, { timeout: 2500 }).catch(() => { });
    await clearSession();
    router.replace('/');
  }, [clearSession, router]);

  const deleteAccount = useCallback(async () => {
    await api.delete('/profile/me');
    destroyParkedMiniPlayer();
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
