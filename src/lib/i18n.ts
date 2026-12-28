import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import HttpBackend from 'i18next-http-backend';
import { storage, STORAGE_KEYS } from './storage';

type AppLanguage = 'en' | 'de';

const getInitialLanguage = (): AppLanguage => {
  const saved = storage.get(STORAGE_KEYS.LANGUAGE) || storage.get(STORAGE_KEYS.LANGUAGE_LEGACY);
  const wanted = saved || (typeof navigator !== 'undefined' && navigator.language) || 'en';
  return wanted.startsWith('de') ? 'de' : 'en';
};

/** Language of this start; the app is not mounted, and so cannot change it, before its texts are here. */
export const startLanguage = getInitialLanguage();

/** Empty until the texts of `startLanguage` are here: i18next loads fallbacks together with a language. */
let fallbacks: AppLanguage[] = [];

const firstLoad = i18n
  .use(HttpBackend)
  .use(initReactI18next)
  .init({
    backend: {
      loadPath: '/locales/{{lng}}/{{ns}}.json',
    },
    lng: startLanguage,
    fallbackLng: () => fallbacks,
    // Retries after 0.35, 0.7 and 1.4 s; then `TextsGate` offers "Try again".
    maxRetries: 3,
    interpolation: {
      escapeValue: false,
    },
    react: {
      // Only a change of language draws the app anew, not the other language arriving later.
      useSuspense: false,
    },
  });

/** True once the app can be drawn without raw keys. */
export const hasTexts = (): boolean => i18n.hasResourceBundle(startLanguage, 'translation');

/** Time for the first screen to load before the other language takes part of the bandwidth. */
const OTHER_LANGUAGE_DELAY_MS = 10_000;

let loading: Promise<boolean> | null = null;
let failedBefore = false;

/**
 * Waits for the texts of the current language; the other one follows later, or at once when somebody
 * switches to it. False when they could not be loaded; calling again tries again. Calls during a load
 * share it.
 */
export function loadTexts(): Promise<boolean> {
  loading ??= load().finally(() => {
    loading = null;
  });
  return loading;
}

async function load(): Promise<boolean> {
  await firstLoad;
  if (failedBefore) await i18n.reloadResources(startLanguage);
  failedBefore = !hasTexts();
  if (failedBefore) return false;
  fallbacks = ['en', 'de'];
  const other = startLanguage === 'de' ? 'en' : 'de';
  setTimeout(() => void i18n.loadLanguages(other), OTHER_LANGUAGE_DELAY_MS);
  return true;
}

/** Screen readers pick the voice by it, browsers whether to offer a translation (#1393). */
const setPageLanguage = (lng: string) => {
  if (typeof document !== 'undefined') document.documentElement.lang = lng;
};
setPageLanguage(startLanguage);

i18n.on('languageChanged', (lng) => {
  setPageLanguage(lng);
  storage.set(STORAGE_KEYS.LANGUAGE, lng);
  storage.set(STORAGE_KEYS.LANGUAGE_LEGACY, lng);
});

export default i18n;
