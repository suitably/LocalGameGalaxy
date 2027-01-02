// @vitest-environment happy-dom
/** What a guest reads in the lobby, with and without a host in the room (#2675). */
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { localeT } from '../../../lib/testing/localeT';
import {
  chosenGameOf,
  partyMailbox,
  universalPartyManager,
  withChosenGame,
  type PartyRoomState,
} from '../../../modules/party';
import { PartyTestDevice } from '../../../modules/party/testing/partyTestDevice';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import { PartyLobby } from '../PartyLobby';
import {
  button,
  click,
  closePage,
  endDevice,
  INVITED,
  joins,
  openPage,
  show,
  startDevice,
  text,
} from '../testing/lobbyPage';

vi.mock(
  'mqtt',
  async () => (await import('../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
const stable = vi.hoisted(() => ({ t: (key: string) => key, i18n: { language: 'en' } }));
stable.t = localeT('en');
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => stable,
}));

const CHOOSING = 'is choosing a game';
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  fakeBroker.reset();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  // The fake broker never says that it is connected.
  vi.spyOn(partyMailbox, 'disconnectedSince', 'get').mockReturnValue(null);
  startDevice();
});
afterEach(() => {
  endDevice();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

it('never says that a host chooses in a room without one, and offers another room', async () => {
  show(<PartyLobby />, INVITED);
  expect(text()).toContain('Looking for the host…');
  expect(text()).not.toContain(CHOOSING);
  expect(button('Join a room')).toBeUndefined();
  await wait(14_000);
  expect(text()).toContain('The host is not in this room.');
  expect(text()).toContain("scan the code on the host's device");
  expect(text()).not.toContain(CHOOSING);
  click('Join a room');
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Scan QR code');
});

it('follows what the host does: choosing, a game for more players, gone', async () => {
  show(<PartyLobby />, INVITED);
  const anna = await PartyTestDevice.open(fakeBroker, 'OTHER1', 'anna');
  const me = universalPartyManager.getRoomState()!.players[0];
  const host = { ...me, id: 'anna', name: 'Anna', isHost: true };
  const room: PartyRoomState = {
    roomId: 'OTHER1',
    hostId: 'anna',
    hostEpoch: 1,
    status: 'lobby',
    activeGame: null,
    players: [host, { ...me, isHost: false }],
    updatedAt: Date.now(),
  };
  const says = async (state: PartyRoomState) => {
    await act(async () => {
      await anna.pingAsHost(state, { player: { name: 'Anna' } });
      await anna.state(state);
    });
    await wait(2_000);
  };
  await says(room);
  expect(text()).toContain(`The host ${CHOOSING}.`);

  const next = withChosenGame(room, { gameType: 'werewolf' }, room.updatedAt + 1)!;
  await says(next);
  expect(text()).toContain('Next: Werewolf');
  expect(text()).toContain('Waiting for more players (2 of 4).');
  expect(text()).not.toContain(CHOOSING);

  await wait(14_000);
  expect(text()).toContain("Anna's device does not answer.");
  expect(button('Join a room')).toBeDefined();
  anna.close();
});

const chosen = () => chosenGameOf(universalPartyManager.getRoomState());

it('the lobby of the host tells the room the chosen game until the page is left', () => {
  show(<PartyLobby />, '?launch=werewolf');
  expect(chosen()).toEqual({ gameType: 'werewolf' });
  joins('ben');
  expect(chosen()).toEqual({ gameType: 'werewolf' });
  closePage();
  expect(chosen()).toBeNull();
  openPage();
});

it('the chosen game is told again when a running one ends', () => {
  show(<PartyLobby />, '?launch=werewolf');
  act(() => void universalPartyManager.launchGame('MYROOM', 'knister'));
  expect(chosen()).toBeNull();
  act(() => void universalPartyManager.returnToLobby('MYROOM'));
  expect(chosen()).toEqual({ gameType: 'werewolf' });
});
