// @vitest-environment happy-dom
/** #2520: a story from before #662 has no key. It says so, is shared again and goes on. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeBroker, isCiphertextOnly } from '../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until } from '../../modules/sync/testing/testPhones';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => {
  const translation = { t: (key: string) => key, i18n: { language: 'en' } }; // the same `t` every time
  return { useTranslation: () => translation };
});
vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const loadApp = async () => ({
  ...(await import('../../context/TitleContext')),
  ...(await import('../../context/LayoutContext')),
  ...(await import('./StorytellerGame')),
  ...(await import('./logic/engine')),
  ...(await import('../../modules/player-management')),
});

let phones: TestPhones;
let host: HTMLElement;
let root: Root | null = null;
let gameId: string;

const seen = () => host.textContent ?? '';
const sent = () => fakeBroker.on(`lgg/storyteller/v1/${gameId}`);

function closeApp() {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  phones.close();
}
async function openStory(phone: string) {
  if (root) closeApp();
  window.location.hash = `#/games/storyteller?gameId=${gameId}`;
  const app = await phones.open(phone, loadApp);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <MemoryRouter>
        <app.TitleProvider>
          <app.LayoutProvider>
            <app.StorytellerGame />
          </app.LayoutProvider>
        </app.TitleProvider>
      </MemoryRouter>,
    ),
  );
  return app;
}
async function tapButton(name: string) {
  const find = () =>
    [...document.querySelectorAll('button')].filter((b) =>
      [b.textContent, b.getAttribute('aria-label')].includes(name),
    );
  await until(() => find().length > 0);
  await act(async () => find().at(-1)!.click());
}

afterEach(() => {
  closeApp();
  fakeBroker.live = false;
  window.location.hash = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('goes on in the open app of the other phone when the new link is tapped there', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}'));
  let link = '';
  vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({
    writeText: async (text: string) => void (link = text),
  } as unknown as Clipboard);
  phones = new TestPhones();
  const anna = await phones.open('anna', loadApp);
  const created = await anna.LocalStoryEngine.createGame({
    name: 'Our story',
    players: ['Anna', 'Ben'],
    language: 'en',
  });
  gameId = created.id;
  const benId = created.players[1].id;
  const invited = await anna.LocalStoryEngine.updateGameDetails(gameId, {
    players: (stored) => anna.inviteSeat(stored, benId),
  });
  const ben = await phones.open('ben', loadApp);
  await ben.LocalStoryEngine.importSnapshot(invited);
  const joined = await ben.LocalStoryEngine.updateGameDetails(gameId, {
    players: (stored) => ben.joinSeatFromLink(stored, benId) ?? stored,
  });
  const again = await phones.open('anna', loadApp);
  await again.LocalStoryEngine.importSnapshot(joined);
  await again.LocalStoryEngine.submitTurn(gameId, { text: 'Once upon a time' });

  await openStory('anna');
  await until(() => seen().includes('common.shareAgainHost'));
  expect(sent()).toEqual([]);
  await tapButton('common.shareAgainButton');
  await tapButton('common.copyLink');
  await until(() => link !== '' && sent().length > 0, 12_000); // once caught up
  expect(isCiphertextOnly(sent()[0], ['Once'])).toBe(true);
  expect(seen()).not.toContain('common.shareAgainHost');

  // Ben's story is open, without Anna's turn and without a way to get it.
  const { LocalStoryEngine } = await openStory('ben');
  await until(() => seen().includes('common.shareAgainGuest'));
  expect((await LocalStoryEngine.getGameSnapshot(gameId)).game.turnNumber).toBe(1);
  const key = new URLSearchParams(link.slice(link.indexOf('?'))).get('key');
  // Without the story in it: it has to come from the broker.
  await act(async () => {
    window.location.hash = `#/games/storyteller?gameId=${gameId}&player=${benId}&key=${key}`;
    window.dispatchEvent(new Event('hashchange'));
  });
  await until(() => host.querySelector('textarea') !== null);
  expect(seen()).not.toContain('common.shareAgainGuest');
  expect((await LocalStoryEngine.getGameSnapshot(gameId)).game.turnNumber).toBe(2);
}, 30_000);
