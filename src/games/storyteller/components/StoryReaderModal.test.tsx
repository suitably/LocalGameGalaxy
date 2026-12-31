// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import { dialogButtons } from '../../../lib/testing/dialogButtons';
import type { StoryEntry, StoryGameRecord } from '../types';
import { StoryReaderModal } from './StoryReaderModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => vi.unstubAllGlobals());

const game = { name: 'Tale' } as StoryGameRecord;
const entries = [
  { id: 'e1', turnNumber: 1, authorName: 'Ann & Bo', text: 'Once', wordCount: 1 } as StoryEntry,
];

it.each([
  ['de', '[Kapitel 1 - Ann & Bo]\nOnce'],
  ['en', '[Chapter 1 - Ann & Bo]\nOnce'],
])('copies the story with %s chapter headings (#1652)', async (lng, chapter) => {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({
    lng,
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false }, // as in lib/i18n.ts
  });
  const writeText = vi.fn(async (_text: string) => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });

  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <StoryReaderModal open onClose={() => {}} game={game} entries={entries} />
      </I18nextProvider>,
    ),
  );
  const label = i18n.t('storyteller.copyStory');
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
  expect(dialogButtons()).toEqual([`${i18n.t('common.close')}: text`, `${label}: outlined`]); // #2376
  await act(async () => button.click());
  expect(writeText.mock.calls[0][0]).toBe(`📖 Tale\n=======\n\n${chapter}`);
  act(() => root.unmount());
});
