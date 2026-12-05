import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import kn from './locales/kn.json';

const STORAGE_KEY = 'pfa_lang';

const readStoredLanguage = (): 'en' | 'kn' => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'kn' ? 'kn' : 'en';
  } catch {
    return 'en';
  }
};

export const setAppLanguage = (lang: 'en' | 'kn') => {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors in restricted/private environments.
  }
  return i18n.changeLanguage(lang);
};

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      kn: { translation: kn },
    },
    lng: readStoredLanguage(),
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;
