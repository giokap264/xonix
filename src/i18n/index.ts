import en from './locales/en';
import it from './locales/it';
import type { Messages } from './locales/messages';

export type TranslationVars = Record<string, string | number>;
export type Translator = (key: string, vars?: TranslationVars) => string;
export type LocaleId = 'en' | 'it';

const dictionaries: Record<LocaleId, Messages> = {
  en,
  it,
};

export interface LocaleDetection {
  language?: string | null;
  search?: string;
}

/** English is the fallback for missing or unsupported locales. `?lang=it` overrides detection. */
export function resolveLocale(language: string | null | undefined): LocaleId {
  const normalized = (language ?? '').toLowerCase();
  if (normalized === 'it' || normalized.startsWith('it-')) return 'it';
  return 'en';
}

export function detectLocale(options: LocaleDetection = {}): LocaleId {
  const search = options.search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const requested = new URLSearchParams(search).get('lang');
  if (requested) return resolveLocale(requested);
  const language = options.language ?? (typeof navigator !== 'undefined' ? navigator.language : null);
  return resolveLocale(language);
}

export function createTranslator(locale: LocaleId): Translator {
  const primary = dictionaries[locale];
  const fallback = dictionaries.en;
  return (key: string, vars?: TranslationVars) => {
    const template = lookup(primary, key) ?? lookup(fallback, key) ?? key;
    return interpolate(template, vars);
  };
}

export function createI18n(options: LocaleDetection = {}): { locale: LocaleId; t: Translator } {
  const locale = detectLocale(options);
  return { locale, t: createTranslator(locale) };
}

function lookup(messages: Messages, key: string): string | undefined {
  const parts = key.split('.');
  let node: unknown = messages;
  for (const part of parts) {
    if (typeof node !== 'object' || node === null || !(part in node)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}
