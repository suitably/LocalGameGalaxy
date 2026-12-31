// @vitest-environment happy-dom
/** "Play over days" on several phones, one open at a time, with a broker that keeps the last state (#1381). */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import LZString from 'lz-string';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../lib/storage';
import { fakeBroker } from '../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until, untilAllSent } from '../../modules/sync/testing/testPhones';
import type { StoryGameSnapshot } from './types';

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
  ...(await import('../../context/headerLayoutContextCore')),
  ...(await import('./StorytellerGame')),
  ...(await import('./logic/engine')),
  ...(await import('./logic/mailboxService')),
  ...(await import('../../modules/player-management')),
  ...(await import('../../modules/sync/roomKeys')),
});
type App = Awaited<ReturnType<typeof loadApp>>;

let phones: TestPhones;
let host: HTMLElement;
let root: Root | null = null;
let gameId: string;
/** Taps an entry of the header menu. */
let tapMenu: (label: string) => void;
/** The story as in the links Anna sent, before her turn. */
let linked: StoryGameSnapshot;
const KEY = 'A'.repeat(43);

const seen = () => host.textContent ?? '';

function closeApp() {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  phones.close();
}

async function openApp(phone: string): Promise<App> {
  if (root) closeApp();
  const app = await phones.open(phone, loadApp);
  const HeaderMenu = () => {
    const { menuItems } = app.useHeaderLayout();
    useEffect(() => {
      tapMenu = (label) => menuItems.find((item) => item.label === label)!.action!();
    });
    return null;
  };
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <MemoryRouter>
        <app.TitleProvider>
          <app.LayoutProvider>
            <app.StorytellerGame />
            <HeaderMenu />
          </app.LayoutProvider>
        </app.TitleProvider>
      </MemoryRouter>,
    ),
  );
  return app;
}

async function tapStory() {
  const title = () => [...host.querySelectorAll('li p')].find((p) => p.textContent === 'Our story');
  await until(() => title() !== undefined);
  await act(async () => (title() as HTMLElement).click());
  await until(() => !seen().includes('storyteller.savedStories')); // the list is closed
}

/** To check that the open app sent nothing (more): it has read the kept state and answered it. */
async function allSent(app: App) {
  await until(() => fakeBroker.isSubscribed(`lgg/storyteller/v1/${gameId}`));
  await untilAllSent(app.storytellerMailboxService, async () => ({
    type: 'STORY_SYNC',
    snapshot: await app.LocalStoryEngine.updateGameDetails(gameId, {}),
  }));
}

/** Fills in fields of the "edit story" dialog, by label, and saves. */
async function editStory(names: Record<string, string>) {
  await act(async () => tapMenu('storyteller.editStory'));
  const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1)!; // not the notification hint
  for (const [label, name] of Object.entries(names)) {
    const id = [...dialog.querySelectorAll('label')].find((l) => l.textContent === label)!.htmlFor;
    const input = dialog.querySelector<HTMLInputElement>(`[id="${id}"]`)!;
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
    await act(async () => {
      set!.call(input, name);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const save = [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'common.save');
  await act(async () => save!.click());
}

/** What a phone that opens the story now gets from the broker. */
async function keptState(): Promise<StoryGameSnapshot> {
  const { storytellerMailboxService, setRoomKey } = await phones.open('looker', loadApp);
  setRoomKey(gameId, KEY, 'local');
  return new Promise((done) =>
    storytellerMailboxService.subscribe(gameId, (message) => done(message.snapshot)),
  );
}

const publish = (app: App, snapshot: StoryGameSnapshot) =>
  app.storytellerMailboxService.publish(gameId, { type: 'STORY_SYNC', snapshot });

/** Anna's story; Ben and Cleo opened their links once. Then Anna wrote a turn and closed the app. */
async function storyWithAnnasTurn() {
  const anna = await phones.open('anna', loadApp);
  const created = await anna.LocalStoryEngine.createGame({
    name: 'Our story',
    players: ['Anna', 'Ben', 'Cleo'],
    language: 'en',
  });
  gameId = created.id;
  anna.setRoomKey(gameId, KEY, 'local');
  const [, benId, cleoId] = created.players.map((p) => p.id);
  let snapshot = await anna.LocalStoryEngine.updateGameDetails(gameId, {
    players: (players) => anna.inviteSeat(anna.inviteSeat(players, benId), cleoId),
  });
  linked = snapshot;
  for (const [phone, playerId] of [
    ['ben', benId],
    ['cleo', cleoId],
  ]) {
    const app = await phones.open(phone, loadApp);
    app.setRoomKey(gameId, KEY, 'local');
    await app.LocalStoryEngine.importSnapshot(snapshot);
    snapshot = await app.LocalStoryEngine.updateGameDetails(gameId, {
      players: (players) => app.joinSeatFromLink(players, playerId) ?? players,
    });
  }
  const again = await phones.open('anna', loadApp);
  await again.LocalStoryEngine.importSnapshot(snapshot);
  await publish(
    again,
    await again.LocalStoryEngine.submitTurn(gameId, { text: 'Once upon a time' }),
  );
}

beforeEach(async () => {
  phones = new TestPhones();
  await storyWithAnnasTurn();
});
afterEach(() => {
  closeApp();
  fakeBroker.live = false;
  window.location.hash = '';
});

it.each([false, true])('a tapped story shows its new turn (stored: %s)', async (early) => {
  const newest = await keptState();
  fakeBroker.latencyMs = 500;
  const { LocalStoryEngine } = await openApp('ben');
  await tapStory();
  if (early) await LocalStoryEngine.importSnapshot(newest);
  await until(() => host.querySelector('textarea') !== null);
  expect(seen()).not.toContain('storyteller.waitingTitle');
  closeApp();
  expect((await keptState()).game.turnNumber).toBe(2);
});

it('a player whose turn it is not leaves the newest turn for the next writer', async () => {
  const before = fakeBroker.published.length;
  const app = await openApp('cleo');
  await tapStory();
  await allSent(app);
  expect(fakeBroker.published.length).toBe(before);
  closeApp();
  expect((await keptState()).entries.map((e) => e.text)).toEqual(['Once upon a time']);
});

it("new notification settings are passed on without undoing Anna's turn", async () => {
  phones.store('cleo', STORAGE_KEYS.NTFY_TOPIC, 'cleos-new-topic');
  const before = fakeBroker.published.length;
  await openApp('cleo');
  await tapStory();
  await until(() => fakeBroker.published.length > before);
  closeApp();
  const { game } = await keptState();
  expect(game.turnNumber).toBe(2);
  expect(game.players[2].ntfyTopic).toBe('cleos-new-topic');
});

it("opening an old link on another phone takes the seat and keeps Anna's turn", async () => {
  const data = LZString.compressToEncodedURIComponent(JSON.stringify(linked));
  const cleoId = linked.game.players[2].id;
  const before = fakeBroker.published.length;
  window.location.hash = `#/games/storyteller?gameId=${gameId}&player=${cleoId}&data=${data}&key=${KEY}`;
  await openApp('cleos-tablet');
  await until(() => fakeBroker.published.length > before);
  const tablet = localStorage.getItem(STORAGE_KEYS.DEVICE_ID);
  closeApp();
  const { game } = await keptState();
  expect(game.turnNumber).toBe(2);
  expect(game.players[2].seat?.deviceId).toBe(tablet);
});

it('a phone that is ahead repairs the shared story when it opens it', async () => {
  const old = await phones.open('old-version', loadApp);
  old.setRoomKey(gameId, KEY, 'local');
  await publish(old, linked); // as every phone did before the fix
  const before = fakeBroker.published.length;
  const app = await openApp('anna');
  await tapStory();
  await until(() => fakeBroker.published.length > before);
  await allSent(app);
  expect(fakeBroker.published.length).toBe(before + 1);
  closeApp();
  expect((await keptState()).game.turnNumber).toBe(2);
});

it("names typed before the newest turn arrived reach the others and keep Anna's turn", async () => {
  const before = fakeBroker.published.length;
  fakeBroker.latencyMs = 1500;
  const { LocalStoryEngine } = await openApp('cleo');
  await tapStory();
  await editStory({ 'storyteller.storyTitleLabel': 'Bedtime story', 'common.player 2': 'Benny' });
  await until(async () => {
    const { game } = await LocalStoryEngine.getGameSnapshot(gameId);
    return game.name === 'Bedtime story';
  });
  const typed = await LocalStoryEngine.getGameSnapshot(gameId);
  expect(typed.game).toMatchObject({ name: 'Bedtime story', turnNumber: 1 }); // still the old copy
  await until(() => fakeBroker.published.length > before, 8000);
  closeApp();
  fakeBroker.latencyMs = 100;
  const { game, entries } = await keptState();
  expect(entries.map((e) => e.text)).toEqual(['Once upon a time']);
  expect(game.name).toBe('Bedtime story');
  expect(game.players.map((p) => p.name)).toEqual(['Anna', 'Benny', 'Cleo']);
}, 15_000);
