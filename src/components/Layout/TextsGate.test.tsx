// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTranslation } from 'react-i18next';
import { mountForTests } from '../../lib/testing/mountForTests';

// The real loading of the texts, against the answers below.
vi.unmock('i18next-http-backend');

const render = mountForTests();
const KEY = 'hub.categories.all';
/** Longer than all automatic retries together (0.35 + 0.7 + 1.4 s). */
const ALL_RETRIES_MS = 3000;

/** Answers the requests for `/locales/<lang>/…`; a test decides when and how. */
const answer = vi.fn<(lang: string) => Promise<Response>>();
const texts = (lang: string) =>
  new Response(JSON.stringify({ hub: { categories: { all: `All (${lang})` } } }));
const asked = () => answer.mock.calls.map(([lang]) => lang);

const Label = () => <p>{useTranslation().t(KEY)}</p>;
const page = () => document.body.textContent;
const button = () => document.querySelector('button');
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** The app starts anew in every test: `i18n.ts` loads the texts when it is imported. */
async function start(language: string) {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
  const { TextsGate } = await import('./TextsGate');
  await render(
    <TextsGate>
      <Label />
    </TextsGate>,
  );
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  localStorage.clear();
  answer.mockReset();
  vi.stubGlobal('fetch', (url: string) => answer(url.split('/')[2]));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('shows the mark, not raw keys, until the texts of the current language are here (#2206)', async () => {
  let arrive = () => {};
  answer.mockImplementation(
    (lang) => new Promise((resolve) => (arrive = () => resolve(texts(lang)))),
  );
  await start('de-DE');
  await wait(5000);
  expect(page()).toBe('');
  expect(document.querySelector('img')?.alt).toBe('Nexumia');
  expect(asked()).toEqual(['de']);

  arrive();
  await wait(0);
  expect(page()).toBe('All (de)');
  expect(asked()).toEqual(['de']);
  await wait(10_000);
  expect(asked()).toEqual(['de', 'en']);
});

it('retries by itself, then offers "Try again" in both languages (#2206)', async () => {
  answer.mockRejectedValue(new TypeError('Failed to fetch'));
  await start('en-US');
  await wait(ALL_RETRIES_MS);
  expect(asked()).toEqual(['en', 'en', 'en', 'en']);
  expect(page()).not.toContain(KEY);
  expect(document.querySelector('[role=alert]')?.textContent).toMatch(/could not.*konnte nicht/);
  expect(button()?.textContent).toMatch(/Try again.*Erneut versuchen/);

  answer.mockImplementation(async (lang) => texts(lang));
  await act(async () => button()?.click());
  await wait(0);
  expect(page()).toBe('All (en)');
});

it('tries again when the connection is back, also after an answer that is no text file', async () => {
  answer.mockImplementation(async () => new Response('<html>Sign in to the Wi-Fi</html>'));
  await start('en-US');
  await wait(0);
  expect(button()).not.toBeNull();

  answer.mockImplementation(async (lang) => texts(lang));
  await act(async () => window.dispatchEvent(new Event('online')));
  await wait(0);
  expect(page()).toBe('All (en)');
});

it('a language that cannot be loaded leaves the texts of the current one, not raw keys', async () => {
  answer.mockImplementation(async (lang) => {
    if (lang === 'de') throw new TypeError('Failed to fetch');
    return texts(lang);
  });
  await start('en-US');
  await wait(0);
  const { default: i18n } = await import('../../lib/i18n');
  await act(async () => void i18n.changeLanguage('de'));
  await wait(ALL_RETRIES_MS);
  expect(i18n.language).toBe('de');
  expect(page()).toBe('All (en)');
});
