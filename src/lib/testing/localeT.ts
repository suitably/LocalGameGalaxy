import de from '../../../public/locales/de/translation.json';
import en from '../../../public/locales/en/translation.json';

const locales: Record<'de' | 'en', unknown> = { de, en };

type Options = Record<string, unknown> | undefined;

/** Test-only `t` that resolves keys from the real locale file and interpolates `{{name}}`. */
export const localeT =
  (lang: 'de' | 'en') =>
  (key: string, options?: Options): string => {
    let value: unknown = locales[lang];
    for (const part of key.split('.')) {
      value = (value as Record<string, unknown> | undefined)?.[part];
    }
    if (typeof value !== 'string') return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(options?.[name] ?? ''));
  };
