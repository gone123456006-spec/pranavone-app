import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

const DARK_MODE_KEY = 'pranavone_dark_mode';

export interface AppColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  chip: string;
  border: string;
  divider: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  tabBar: string;
  inputBg: string;
  danger: string;
}

const LIGHT_COLORS: AppColors = {
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceAlt: '#F3F6F8',
  chip: '#F3F4F6',
  border: '#E5E7EB',
  divider: '#E5E7EB',
  text: '#111827',
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  accent: '#0A66C2',
  accentSoft: '#E8F1FA',
  tabBar: '#FFFFFF',
  inputBg: '#F3F4F6',
  danger: '#DC2626',
};

// YouTube Dark Mode palette (#0F0F0F base, #212121 elevated, #272727 chips/borders, #F1F1F1 text, #3EA6FF accent)
const YOUTUBE_DARK_COLORS: AppColors = {
  bg: '#0F0F0F',
  surface: '#181818',
  surfaceAlt: '#212121',
  chip: '#272727',
  border: '#272727',
  divider: '#272727',
  text: '#F1F1F1',
  textSecondary: '#AAAAAA',
  textMuted: '#888888',
  accent: '#3EA6FF',
  accentSoft: '#1D2A38',
  tabBar: '#0F0F0F',
  inputBg: '#272727',
  danger: '#F87171',
};

interface ThemeState {
  isDark: boolean;
  hydrated: boolean;
  setDarkMode: (dark: boolean) => Promise<void>;
  hydrateTheme: () => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  isDark: false,
  hydrated: false,
  setDarkMode: async (dark) => {
    set({ isDark: dark });
    if (Platform.OS !== 'web') {
      try {
        await SecureStore.setItemAsync(DARK_MODE_KEY, dark ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
    }
  },
  hydrateTheme: async () => {
    if (Platform.OS !== 'web') {
      try {
        const stored = await SecureStore.getItemAsync(DARK_MODE_KEY);
        if (stored === '1') {
          set({ isDark: true, hydrated: true });
          return;
        }
      } catch {
        // Ignore storage errors
      }
    }
    set({ hydrated: true });
  },
}));

export function useAppTheme(): {
  isDark: boolean;
  colors: AppColors;
  setDarkMode: (dark: boolean) => Promise<void>;
} {
  const isDark = useThemeStore((s) => s.isDark);
  const setDarkMode = useThemeStore((s) => s.setDarkMode);
  return {
    isDark,
    colors: isDark ? YOUTUBE_DARK_COLORS : LIGHT_COLORS,
    setDarkMode,
  };
}
