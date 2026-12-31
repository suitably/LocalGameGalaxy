// @vitest-environment happy-dom
/** #2442: a word guessed at the first try is one attempt, not "1 attempts". */
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { expect, it } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { RoundSuccessModal } from './RoundSuccessModal';

const show = mountForTests();

it.each([
  ['en', 1, 'Solved round 3 in 1 attempt!'],
  ['en', 2, 'Solved round 3 in 2 attempts!'],
  ['de', 1, 'Runde 3 mit 1 Versuch gelöst!'],
  ['de', 2, 'Runde 3 mit 2 Versuchen gelöst!'],
])('%s, %i: %s', async (lng, guessesCount, line) => {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({
    lng,
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  await show(
    <I18nextProvider i18n={i18n}>
      <RoundSuccessModal
        open
        word="Haus"
        roundNumber={3}
        guessesCount={guessesCount}
        onNextRound={() => {}}
      />
    </I18nextProvider>,
  );
  expect(document.body.textContent).toContain(line);
});
