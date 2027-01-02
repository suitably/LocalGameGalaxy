// @vitest-environment happy-dom
/**
 * #2456: an invite link that is cut off or whose story is gone is said, and the link stays.
 * #2476: so is one whose story or seat this device cannot store, with that reason.
 */
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router-dom';
import LZString from 'lz-string';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LayoutProvider } from '../../context/LayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { NotifyContext } from '../../hooks/notifyContextCore';
import { localeT } from '../../lib/testing/localeT';
import { StorytellerGame } from './StorytellerGame';
import { LocalStoryEngine } from './logic/engine';
import { DEFAULT_MODIFIER_SETTINGS } from './logic/modifiers';
import type { StoryGameSnapshot } from './types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const translation = vi.hoisted(() => ({ t: (key: string) => key, i18n: { language: 'en' } }));
vi.mock('react-i18next', () => ({ useTranslation: () => translation }));
vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/i18n', () => {
  const t = (key: string, options?: object) => key + JSON.stringify(options ?? ''); // two player names
  return { default: { t, language: 'en' } };
});
vi.mock(
  'mqtt',
  async () => (await import('../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);

const NOTICE = 'This story could not be opened.';
const NOT_STORED = "This story could not be opened: this device's storage may be full or blocked.";
let host: HTMLElement;
let root: Root;
/** A new one for each test: an opening that ends after its test does not speak in the next (#2610). */
let notify = vi.fn();
/** The address the router knows; the way back from the settings leads there. */
const Known = () => {
  const { search, hash } = useLocation();
  return <i data-known={search + hash} />;
};
const known = () => host.querySelector<HTMLElement>('[data-known]')!.dataset.known;

/** The story another phone invites to; it is not on this device. */
const snapshotOf = (id: string): StoryGameSnapshot => ({
  game: {
    id,
    name: 'Our story',
    type: 'local',
    status: 'writing',
    turnNumber: 1,
    createdAt: '2026-12-31T08:00:00.000Z',
    updatedAt: '2026-12-31T08:00:00.000Z',
    players: ['Anna', 'Ben'].map((name, i) => ({ id: `p${i + 1}`, name })),
    currentPlayerIndex: 0,
    options: { language: 'en', modifiers: DEFAULT_MODIFIER_SETTINGS },
  },
  entries: [],
});
const pack = (value: unknown) => LZString.compressToEncodedURIComponent(JSON.stringify(value));
const linkTo = (id: string, data?: string) =>
  `#/games/storyteller?gameId=${id}&player=p2${data ? `&data=${data}` : ''}`;

const shown = (ready: () => boolean) =>
  vi.waitFor(async () => {
    await act(async () => {});
    expect(ready()).toBe(true);
  });
const says = (text: string) => host.textContent!.includes(text);
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label);

/** Sets the address while no page listens: happy-dom fires `hashchange` later, for a second opening. */
const setHash = (hash: string) =>
  new Promise<unknown>((done) => {
    if (window.location.hash === hash) return done(null);
    window.addEventListener('hashchange', done, { once: true });
    window.location.hash = hash;
  });
/** The same link opened again on the page that is already there. */
const openAgain = (link: string) =>
  act(async () => {
    // A new hash fires the event by itself; the browser reloads the page for the same one.
    if (window.location.hash !== link) window.location.hash = link;
    else window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
/** Every write to IndexedDB fails from now on. */
const fillStorage = () =>
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

async function openLink(link: string) {
  await setHash(link);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <BrowserRouter>
        <Known />
        <NotifyContext.Provider value={notify}>
          <TitleProvider>
            <LayoutProvider>
              <StorytellerGame />
            </LayoutProvider>
          </TitleProvider>
        </NotifyContext.Provider>
      </BrowserRouter>,
    ),
  );
}

beforeEach(() => {
  localStorage.clear();
  notify = vi.fn();
  translation.t = localeT('en');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  await setHash('');
  vi.restoreAllMocks();
});

it('says that a link cut off in the middle of its data cannot be opened, and keeps it', async () => {
  const data = pack(snapshotOf('cut'));
  const link = linkTo('cut', data.slice(0, data.length / 2));
  await openLink(link);
  await shown(() => says(NOTICE));
  expect(window.location.hash).toBe(link);
});

it('says the same for a story that is not on this device, in German too', async () => {
  translation.t = localeT('de');
  await openLink(linkTo('gone'));
  await shown(() => says('Diese Geschichte lässt sich nicht öffnen.'));
  expect(window.location.hash).toBe(linkTo('gone'));
});

it('says the same for data without a story', async () => {
  const link = linkTo('empty', pack({}));
  await openLink(link);
  await shown(() => says(NOTICE));
  expect(window.location.hash).toBe(link);
});

it('opens the story of a complete link without a notice and removes the link', async () => {
  await openLink(linkTo('whole', pack(snapshotOf('whole'))));
  await shown(() => window.location.hash === '#/games/storyteller');
  await shown(() => !button('Start story'));
  expect(says(NOTICE)).toBe(false);
});

it('opens a story of this device although the data is cut off', async () => {
  await LocalStoryEngine.importSnapshot(snapshotOf('here'));
  const data = pack(snapshotOf('here'));
  await openLink(linkTo('here', data.slice(0, data.length / 2)));
  await shown(() => window.location.hash === '#/games/storyteller');
  await shown(() => !button('Start story'));
  expect(says(NOTICE)).toBe(false);
});

it('opens the link when it is sent again, on the same page', async () => {
  await openLink(linkTo('again'));
  await shown(() => says(NOTICE));
  await act(async () => {
    window.location.hash = linkTo('again', pack(snapshotOf('again')));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  await shown(() => !button('Start story'));
  expect(says(NOTICE)).toBe(false);
});

it('forgets the link once another story is started', async () => {
  await openLink(linkTo('other'));
  await shown(() => says(NOTICE));
  expect(known()).toContain('gameId=other');
  await act(async () => button('Start story')!.click());
  await shown(() => !button('Start story'));
  expect(window.location.hash).not.toContain('gameId');
  expect(known()).not.toContain('gameId');
});

it('says it at once while a story is open, and leaves that story open', async () => {
  await openLink(linkTo('open', pack(snapshotOf('open'))));
  await shown(() => !button('Start story'));
  await shown(() => window.location.hash === '#/games/storyteller');
  await openAgain(linkTo('unknown'));
  await shown(() => notify.mock.calls.length > 0);
  expect(notify).toHaveBeenCalledWith(expect.stringContaining(NOTICE), 'warning');
  expect(button('Start story')).toBeUndefined();
});

it('says that a new story could not be stored, and opens it once there is room', async () => {
  const full = fillStorage();
  const link = linkTo('full', pack(snapshotOf('full')));
  await openLink(link);
  await shown(() => says(NOT_STORED));
  expect(says(NOTICE)).toBe(false);
  expect(window.location.hash).toBe(link);

  full.mockRestore();
  await openAgain(link);
  await shown(() => !button('Start story'));
  await shown(() => window.location.hash === '#/games/storyteller');
});

it.each([
  ['with the story in the link', 'seat', pack(snapshotOf('seat'))],
  ['with the id only', 'seatById', undefined],
])('says that the seat in a story of this device could not be stored, %s', async (_, id, data) => {
  await LocalStoryEngine.importSnapshot(snapshotOf(id));
  fillStorage();
  const link = linkTo(id, data);
  await openLink(link);
  await shown(() => says(NOT_STORED));
  expect(window.location.hash).toBe(link);
});

it('says the same when the stories of this device cannot be read', async () => {
  vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(() => {
    throw new DOMException('broken', 'UnknownError');
  });
  await openLink(linkTo('unreadable'));
  await shown(() => says(NOT_STORED));
});

it('says a full storage at once while a story is open, and leaves that story open', async () => {
  await openLink(linkTo('first', pack(snapshotOf('first'))));
  await shown(() => !button('Start story'));
  await shown(() => window.location.hash === '#/games/storyteller');
  fillStorage();
  await openAgain(linkTo('second', pack(snapshotOf('second'))));
  await shown(() => notify.mock.calls.length > 0);
  expect(notify).toHaveBeenCalledWith(expect.stringContaining(NOT_STORED), 'error');
  expect(notify).not.toHaveBeenCalledWith(expect.stringContaining(NOTICE), 'warning');
  expect(button('Start story')).toBeUndefined();
});
