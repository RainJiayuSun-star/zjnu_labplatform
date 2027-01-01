import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en.js';
import zhCN from './zh-CN.js';

export const LOCALE_STORAGE_KEY = 'labplatform_locale';
export const SUPPORTED_LOCALES = ['zh-CN', 'en'];
export const DEFAULT_LOCALE = 'zh-CN';

const DICTS = {
  en,
  'zh-CN': zhCN,
};

function getByPath(obj, path) {
  if (!obj || typeof path !== 'string') return undefined;
  const parts = path.split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in cur) {
      cur = cur[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function interpolate(str, vars) {
  if (!vars || typeof str !== 'string') return str;
  return str.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

function readInitialLocale() {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored && SUPPORTED_LOCALES.includes(stored)) return stored;
  } catch {
    // Ignore storage errors (e.g., restricted environments)
  }
  return DEFAULT_LOCALE;
}

const I18nContext = createContext({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key, vars) => {
    const loc = readInitialLocale();
    return interpolate(getByPath(DICTS[loc], key) ?? getByPath(DICTS.en, key) ?? key, vars);
  },
});

export function I18nProvider({ children, initialLocale }) {
  const [locale, setLocaleState] = useState(() =>
    initialLocale && SUPPORTED_LOCALES.includes(initialLocale)
      ? initialLocale
      : readInitialLocale(),
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback((next) => {
    if (!SUPPORTED_LOCALES.includes(next)) return;
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const t = useCallback(
    (key, vars) => {
      const val = getByPath(DICTS[locale], key) ?? getByPath(DICTS.en, key) ?? key;
      return typeof val === 'string' ? interpolate(val, vars) : val;
    },
    [locale],
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
