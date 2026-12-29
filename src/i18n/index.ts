import { en, type Translations } from './en';
import { uk } from './uk';

export type Locale = 'en' | 'uk';

export const TRANSLATIONS: Record<Locale, Translations> = {
  en,
  uk,
};

export function getInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem('kvc-locale');
    if (saved === 'en' || saved === 'uk') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'en';
}
