// @vitest-environment happy-dom
/** #2264: a story or a turn that this device cannot store is said, and the text stays. */
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayoutProvider } from '../../context/LayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { NotifyContext } from '../../hooks/notifyContextCore';
import { StorytellerGame } from './StorytellerGame';
import { LocalStoryEngine } from './logic/engine';
import { DEFAULT_MODIFIER_SETTINGS } from './logic/modifiers';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => {
  const translation = { t: (key: string) => key, i18n: { language: 'en' } }; // the same `t` every time
  return { useTranslation: () => translation };
});
vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));
vi.mock(
  'mqtt',
  async () => (await import('../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);

const notify = vi.fn();
let host: HTMLElement;
let root: Root;

const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label);
/** Lets React show what arrived until `ready`. */
const shown = (ready: () => boolean, timeout = 1000) =>
  vi.waitFor(async () => {
    await act(async () => {});
    expect(ready()).toBe(true);
  }, timeout);
const textField = () => host.querySelector('textarea');
const drafts = () => Object.keys(localStorage).filter((key) => key.includes('draft'));

const openPage = () => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  return act(async () =>
    root.render(
      <NotifyContext.Provider value={notify}>
        <MemoryRouter>
          <TitleProvider>
            <LayoutProvider>
              <StorytellerGame />
            </LayoutProvider>
          </TitleProvider>
        </MemoryRouter>
      </NotifyContext.Provider>,
    ),
  );
};
async function openStory(name: string, modifiers = DEFAULT_MODIFIER_SETTINGS) {
  await LocalStoryEngine.createGame({ name, players: ['Anna', 'Ben'], modifiers });
  await openPage();
  const title = () =>
    [...host.querySelectorAll<HTMLElement>('li p')].find((p) => p.textContent === name);
  await shown(() => title() !== undefined);
  await act(async () => title()!.click());
  await shown(() => textField() !== null);
}
/** Every write to IndexedDB fails from now on. */
const fillStorage = () =>
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

beforeEach(() => {
  localStorage.clear();
  notify.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

it('says that a new story could not be stored and stays in the lobby', async () => {
  await openPage();
  fillStorage();
  await act(async () => button('storyteller.startStory')!.click());
  await shown(() => notify.mock.calls.length > 0);
  expect(notify).toHaveBeenCalledExactlyOnceWith('storyteller.startFailed', 'error');
  expect(button('storyteller.startStory')).toBeDefined();
});

it('keeps the text of a turn that could not be stored, to send it again', async () => {
  await openStory('Full');
  await act(async () => {
    const { set } = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!;
    set!.call(textField(), 'Once upon a time');
    textField()!.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const full = fillStorage();
  await act(async () => button('storyteller.submitTurn')!.click());
  await shown(() => notify.mock.calls.length > 0);
  expect(notify).toHaveBeenCalledExactlyOnceWith('storyteller.turnFailed', 'error');
  expect(textField()!.value).toBe('Once upon a time');
  expect(drafts()).toHaveLength(1);

  full.mockRestore();
  await act(async () => button('storyteller.submitTurn')!.click());
  await shown(() => textField()?.value === '');
  expect(notify).toHaveBeenCalledOnce();
  expect(drafts()).toEqual([]);
});

it('a turn whose time ran out while the storage was full can be passed on without a text', async () => {
  const timeAttack = { enabled: true, timeLimitSeconds: 1 };
  await openStory('Timed', { ...DEFAULT_MODIFIER_SETTINGS, timeAttack });
  const full = fillStorage();
  await shown(() => notify.mock.calls.length > 0, 3000);
  expect(host.textContent).toContain('authorInputTitle: Anna');
  expect(button('storyteller.submitTurn')!.disabled).toBe(false);

  full.mockRestore();
  await act(async () => button('storyteller.submitTurn')!.click());
  await shown(() => host.textContent!.includes('authorInputTitle: Ben'));
});
