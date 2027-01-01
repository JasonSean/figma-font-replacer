import { createContext, useContext } from 'react';
import {
  defaultLocale,
  format,
  languageName,
  locales,
  translate,
  type Key,
  type Locale,
  type Message,
  type Values,
} from '../i18n';

export const LanguageContext = createContext(defaultLocale);
export function useText() {
  const locale = useContext(LanguageContext);
  return {
    locale,
    t: (key: Key, values?: Values) => translate(locale, key, values),
    describe: (message: Message) => format(locale, message),
  };
}
export function LanguageSwitch({ onSelect }: { onSelect: (value: Locale) => void }) {
  const { locale, t } = useText();
  return (
    <div className="language-switch" role="group" aria-label={t('app.language')}>
      {locales.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-label={languageName(code).name}
          title={languageName(code).name}
          aria-pressed={locale === code}
          onClick={() => onSelect(code)}
        >
          {languageName(code).short}
        </button>
      ))}
    </div>
  );
}
