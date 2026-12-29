import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { useEffect } from 'react';
import { AuthProvider } from '@/auth/AuthProvider';
import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { PersistentBottomNav } from '@/components/floating-bottom-nav';
import { MiniPlayer } from '@/components/mini-player';
import { useCoursesStore } from '@/store/courses.store';
import { useLanguageStore } from '@/store/language.store';
import { useAppTheme, useThemeStore } from '@/store/theme.store';

SplashScreen.preventAutoHideAsync();

const WhiteTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: '#FFFFFF',
    card: '#FFFFFF',
    text: '#111827',
    border: '#E5E7EB',
    primary: '#111827',
  },
};

const YouTubeDarkTheme = {
  ...DefaultTheme,
  dark: true,
  colors: {
    ...DefaultTheme.colors,
    background: '#0F0F0F',
    card: '#181818',
    text: '#F1F1F1',
    border: '#272727',
    primary: '#FFFFFF',
  },
};

export default function RootLayout() {
  const hydrateLanguage = useLanguageStore((s) => s.hydrateLanguage);
  const hydrateTheme = useThemeStore((s) => s.hydrateTheme);
  const hydrateCourses = useCoursesStore((s) => s.hydrateCourses);
  const { isDark, colors } = useAppTheme();

  useEffect(() => {
    void hydrateLanguage();
    void hydrateTheme();
    void hydrateCourses();
  }, [hydrateCourses, hydrateLanguage, hydrateTheme]);

  return (
    <ThemeProvider value={isDark ? YouTubeDarkTheme : WhiteTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AnimatedSplashOverlay />
      <AuthProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: 'slide_from_right',
            animationDuration: 280,
          }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="home" />
          <Stack.Screen name="login" />
          <Stack.Screen name="otp" />
          <Stack.Screen name="create-profile" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="courses" />
          <Stack.Screen name="course/[id]" />
          <Stack.Screen
            name="course/watch"
            options={{ gestureEnabled: false }}
          />
        </Stack>
        <PersistentBottomNav />
        <MiniPlayer />
      </AuthProvider>
    </ThemeProvider>
  );
}
