// @vitest-environment happy-dom
/** Time attack with every player on one device: the countdown of each turn (#1386). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayoutProvider } from '../../context/LayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { StorytellerGame } from './StorytellerGame';
import { LocalStoryEngine } from './logic/engine';
import { DEFAULT_MODIFIER_SETTINGS } from './logic/modifiers';
import type { StoryEntry } from './types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => {
  const t = (key: string, options?: { returnObjects?: boolean }) =>
    options?.returnObjects ? ['Line A.', 'Line B.', 'Line C.'] : key;
  const translation = { t, i18n: { language: 'en' } }; // the same `t` every time
  return { useTranslation: () => translation };
});
vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));
vi.mock(
  'mqtt',
  async () => (await import('../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);

const rows = vi.hoisted(() => ({
  games: new Map<string, unknown>(),
  entries: new Map<string, unknown>(),
}));
/** An IndexedDB request that succeeds at once. */
const request = (result?: unknown) => {
  const pending: { result: unknown; onsuccess?: () => void } = { result };
  queueMicrotask(() => pending.onsuccess?.());
  return pending;
};
vi.mock('./logic/db', () => ({
  STORE_GAMES: 'games',
  STORE_ENTRIES: 'entries',
  getByKey: async (store: keyof typeof rows, id: string) => rows[store].get(id) ?? null,
  getAll: async (store: keyof typeof rows) => [...rows[store].values()],
  putItem: async (store: keyof typeof rows, row: { id: string }) =>
    void rows[store].set(row.id, row),
  updateItem: async (store: keyof typeof rows, id: string, change: (row: unknown) => unknown) => {
    const next = change(rows[store].get(id) ?? null);
    rows[store].set(id, next);
    return next;
  },
  withStores: async (_stores: string[], _mode: string, change: (tx: unknown) => unknown) =>
    change({
      objectStore: (store: keyof typeof rows) => ({
        get: (id: string) => request(rows[store].get(id)),
        put: (row: { id: string }) => request(void rows[store].set(row.id, row)),
        index: () => ({ getAll: () => request([...rows[store].values()]) }),
      }),
    }),
}));

const LIMIT = 15;
let host: HTMLElement;
let root: Root;

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
/** Second by second: React shows changes at the end of each `act`. */
async function seconds(n: number) {
  for (let i = 0; i < n; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
  await settle();
}
/** The seconds shown in the timer bar. */
const timeLeft = () => Number(/(\d+)s/.exec(host.textContent ?? '')?.[1]);
const writer = () => /authorInputTitle: (\w+)/.exec(host.textContent ?? '')?.[1];
const textField = () => host.querySelector('textarea')!;
const texts = () => [...rows.entries.values()].map((entry) => (entry as StoryEntry).text);

async function write(text: string) {
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setValue.call(textField(), text);
    textField().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function send() {
  const button = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'storyteller.submitTurn',
  )!;
  await act(async () => button.click());
  await settle();
}

async function openStory(wordRoulette: boolean) {
  await LocalStoryEngine.createGame({
    name: 'Our story',
    players: ['Anna', 'Ben'],
    language: 'en',
    modifiers: {
      ...DEFAULT_MODIFIER_SETTINGS,
      timeAttack: { enabled: true, timeLimitSeconds: LIMIT },
      wordRoulette: { enabled: wordRoulette, wordsPerTurn: 3 },
    },
  });
  await openPage();
}

/** Opens the app and the story in it. */
async function openPage() {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <TitleProvider>
          <LayoutProvider>
            <StorytellerGame />
          </LayoutProvider>
        </TitleProvider>
      </MemoryRouter>,
    ),
  );
  const title = [...host.querySelectorAll('li p')].find((p) => p.textContent === 'Our story');
  await act(async () => (title as HTMLElement).click());
  await settle();
  expect(writer()).toMatch(/^Anna/); // a kept text follows the name without a space
}

async function leaveAndReturn() {
  act(() => root.unmount());
  host.remove();
  await openPage();
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal('IDBKeyRange', { only: (value: unknown) => value });
  rows.games.clear();
  rows.entries.clear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('the next writer starts with the full time and an empty text field', async () => {
  await openStory(false);
  await seconds(6);
  expect(timeLeft()).toBe(LIMIT - 6);
  await write('Once upon a time');
  await send();
  expect(writer()).toBe('Ben');
  expect(timeLeft()).toBe(LIMIT);
  expect(textField().value).toBe('');
});

it('every turn that runs out is followed by one with the full time', async () => {
  await openStory(false);
  await seconds(LIMIT);
  expect([writer(), timeLeft()]).toEqual(['Ben', LIMIT]);
  await seconds(LIMIT);
  expect([writer(), timeLeft()]).toEqual(['Anna', LIMIT]);
  expect(texts()).toEqual(['Line B.', 'Line C.']); // never the same sentence twice in a row (#2452)
});

it('a turn that runs out passes on without the roulette words, with what was written', async () => {
  await openStory(true);
  await seconds(LIMIT);
  expect([writer(), timeLeft()]).toEqual(['Ben', LIMIT]);
  await write('Half a sent');
  await seconds(LIMIT);
  expect([writer(), timeLeft()]).toEqual(['Anna', LIMIT]);
  expect(texts()).toEqual(['Line B.', 'Half a sent']);
});

it('the time of a finished story does not run on', async () => {
  await openStory(false);
  await seconds(LIMIT);
  await seconds(LIMIT);
  const finish = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'storyteller.finishStory',
  )!;
  await act(async () => finish.click());
  await seconds(2 * LIMIT);
  expect(timeLeft()).toBe(LIMIT);
  expect(texts()).toHaveLength(2);
});

it('an unsent text is still there after leaving the story, with the time that was left (#2199)', async () => {
  await openStory(false);
  await seconds(4);
  await write('Once upon a time');
  await seconds(2);
  await leaveAndReturn();
  expect(textField().value).toBe('Once upon a time');
  expect(timeLeft()).toBe(LIMIT - 6);
});

it('the draft goes when the turn is sent or its time is up', async () => {
  await openStory(false);
  await write('Once upon a time');
  await send();
  expect(Object.keys(localStorage).filter((key) => key.includes('draft'))).toEqual([]);
  await write('there was');
  await seconds(LIMIT);
  expect(texts()).toEqual(['Once upon a time', 'there was']);
  expect(Object.keys(localStorage).filter((key) => key.includes('draft'))).toEqual([]);
  expect([writer(), textField().value]).toEqual(['Anna', '']);
});
