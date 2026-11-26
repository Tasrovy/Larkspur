import { create } from "zustand";
import {
  DEFAULT_LOCALE,
  LOCALE_CATALOG,
  translate,
  type LocaleDescriptor,
  type LocaleId,
  type TranslationKey,
} from "./locales";

const LOCALE_STORAGE_KEY = "larkspur.uiLocale.v1";

function isLocaleId(value: unknown): value is LocaleId {
  return typeof value === "string" && LOCALE_CATALOG.some((item) => item.id === value);
}

function loadSavedLocale(): LocaleId {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocaleId(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LOCALE;
}

function applyDocumentLocale(locale: LocaleId): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
    document.title = translate(locale, "app.title");
  }
}

interface I18nStoreState {
  locale: LocaleId;
  setLocale: (locale: LocaleId) => void;
}

const initialLocale = loadSavedLocale();
applyDocumentLocale(initialLocale);

export const useI18nStore = create<I18nStoreState>((set) => ({
  locale: initialLocale,
  setLocale: (locale) => {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore storage errors
    }
    applyDocumentLocale(locale);
    set({ locale });
  },
}));

export function tGlobal(key: TranslationKey, params?: Record<string, string | number>): string {
  return translate(useI18nStore.getState().locale, key, params);
}

export function getActiveLocaleDescriptor(locale?: LocaleId): LocaleDescriptor {
  const id = locale ?? useI18nStore.getState().locale;
  return LOCALE_CATALOG.find((item) => item.id === id) ?? LOCALE_CATALOG[0];
}

export function useI18n() {
  const locale = useI18nStore((s) => s.locale);
  const setLocale = useI18nStore((s) => s.setLocale);
  const descriptor = getActiveLocaleDescriptor(locale);

  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(locale, key, params);

  return {
    locale,
    descriptor,
    locales: LOCALE_CATALOG,
    setLocale,
    t,
  };
}

export * from "./locales";
