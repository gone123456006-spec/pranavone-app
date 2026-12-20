import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import {
  APP_LANGUAGES,
  type AppLanguage,
  TRANSLATIONS,
  type TranslationDict,
} from '@/i18n/translations';

const LANGUAGE_KEY = 'pranavone_app_language';

function isAppLanguage(value: string): value is AppLanguage {
  return (APP_LANGUAGES as readonly string[]).includes(value);
}

interface LanguageState {
  language: AppLanguage;
  hydrated: boolean;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  hydrateLanguage: () => Promise<void>;
}

export const useLanguageStore = create<LanguageState>((set) => ({
  language: 'English',
  hydrated: false,
  setLanguage: async (lang) => {
    set({ language: lang });
    if (Platform.OS !== 'web') {
      try {
        await SecureStore.setItemAsync(LANGUAGE_KEY, lang);
      } catch {
        // Ignore storage errors on unsupported runtimes
      }
    }
  },
  hydrateLanguage: async () => {
    if (Platform.OS !== 'web') {
      try {
        const stored = await SecureStore.getItemAsync(LANGUAGE_KEY);
        if (stored && isAppLanguage(stored)) {
          set({ language: stored, hydrated: true });
          return;
        }
      } catch {
        // Ignore storage errors
      }
    }
    set({ hydrated: true });
  },
}));

export function useTranslation(): {
  t: TranslationDict;
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => Promise<void>;
} {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  return {
    t: TRANSLATIONS[language],
    language,
    setLanguage,
  };
}
