import { act } from 'react';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import de from '../../../public/locales/de/translation.json';
import en from '../../../public/locales/en/translation.json';

/** The app's real texts, plurals and interpolation in one language. */
export const realTexts = (lng: 'de' | 'en') =>
  i18next.use(initReactI18next).init({
    lng,
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false }, // as in lib/i18n.ts
  });

/** Presses the n-th button with this accessible name. */
export const pressNamed = (name: string, index = 0) =>
  act(async () => {
    const named = [...document.querySelectorAll('button')].filter(
      (b) => b.getAttribute('aria-label') === name || b.textContent === name,
    );
    named[index].click();
  });

/** Title, text and buttons of the question on top. */
export const openQuestion = () => {
  const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1)!;
  return {
    title: dialog.querySelector('h2')?.textContent,
    text: dialog.querySelector('.MuiDialogContent-root')?.textContent,
    buttons: [...dialog.querySelectorAll('button')].map((b) => b.textContent),
  };
};
