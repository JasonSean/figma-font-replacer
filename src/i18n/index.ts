import { catalogs } from './catalog';

export type Locale = keyof typeof catalogs;
export const defaultLocale: Locale = 'zh-CN';
export const languageStorageKey = 'font-replacer.language';
export const locales = (Object.keys(catalogs) as Locale[]).sort(
  (a, b) => Number(b === defaultLocale) - Number(a === defaultLocale),
);
export const languageName = (locale: Locale) => catalogs[locale];
export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(catalogs, value);

export type Key = keyof (typeof catalogs)['zh-CN']['messages'];
export type Values = Record<string, string | number | Message>;
export interface Message {
  key: Key;
  values?: Values;
}
export const msg = (key: Key, values?: Values): Message => (values ? { key, values } : { key });

// Messages stay structured across the bridge. Only the display/export boundary formats them.
// {n:item:items} is the compact singular/plural form used by the English dictionary.
export function translate(locale: Locale, key: Key, values: Values = {}): string {
  return catalogs[locale].messages[key].replace(
    /\{(\w+)(?::([^:{}]+):([^{}]+))?\}/g,
    (_, name: string, singular?: string, plural?: string) => {
      const value = values[name];
      if (singular !== undefined) return Number(value) === 1 ? singular : plural!;
      return typeof value === 'object' ? format(locale, value) : String(value ?? '');
    },
  );
}
export const format = (locale: Locale, message: Message): string =>
  translate(locale, message.key, message.values);
export class MessageError extends Error {
  constructor(readonly diagnostic: Message) {
    super(format(defaultLocale, diagnostic));
  }
}
