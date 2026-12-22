import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { releaseRoomPeers, retainRoomPeer } from '../../room-game';
import { universalPartyManager, type PartyRoomState } from '../logic/universalPartyManager';
import { PartyDeviceNotice } from './PartyDeviceNotice';

const code = vi.hoisted(() => ({ current: 'K7PM-4QXA-9TBR' as string | null }));
vi.mock('../hooks/useDeviceCode', () => ({
  useDeviceCode: () => code.current,
  useOwnDeviceCode: () => code.current,
}));
const temporary = vi.hoisted(() => ({ current: false }));
vi.mock('../../room-game/sealed', async (original) => ({
  ...(await original<object>()),
  isDeviceKeyTemporary: () => temporary.current,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: object) => `${key}${values ? JSON.stringify(values) : ''}`,
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  releaseRoomPeers('R');
});
const render = () =>
  renderToStaticMarkup(<PartyDeviceNotice roomId="R" />).replaceAll('&quot;', '"');

it('shows nothing while every device is known', () => {
  expect(render()).toBe('');
});

it('asks about an unknown device with its code; refusing is the main button', () => {
  const ben = { id: 'ben', name: 'Ben', key: 'k' };
  vi.spyOn(universalPartyManager, 'unknownDevices').mockReturnValue([ben]);
  const html = render();
  expect(html).toContain('party.device.question{"name":"Ben","code":"K7PM-4QXA-9TBR"}');
  expect(html).toMatch(/MuiButton-contained[^>]*>party\.device\.refuse</);
  expect(html).toContain('party.device.allow');
  expect(html).not.toContain('disabled=""');
  // Nothing to compare yet: nobody can be let in.
  code.current = null;
  expect(render()).toContain('disabled=""');
  code.current = 'K7PM-4QXA-9TBR';
});

it('tells a refused device that the host does not recognize it', () => {
  retainRoomPeer('game', 'R', () => ({ stop: () => {}, isRefused: true }));
  expect(render()).toContain('party.device.refusedTitle');
});

it('says when an app in the room is too old for the game', () => {
  retainRoomPeer('game', 'R', () => ({ stop: () => {}, hearsOldApp: true }));
  expect(render()).toContain('party.device.oldAppTitle');
});

it('says when the key lives in this tab only', () => {
  temporary.current = true;
  expect(render()).toContain('party.device.temporary');
  temporary.current = false;
});

it('names the players whose app is too old', () => {
  vi.spyOn(universalPartyManager, 'outdatedApps').mockReturnValue(['Olga', 'Ben']);
  expect(render()).toContain('party.device.outdated{"names":"Olga, Ben"}');
});

it('asks which host to follow; staying is the main button', () => {
  const claim = { id: 'mallory', name: 'Mallory' };
  vi.spyOn(universalPartyManager, 'contestedHost').mockReturnValue(claim);
  const html = render();
  expect(html).toContain('party.device.contested{');
  expect(html).toMatch(/MuiButton-contained[^>]*>party\.device\.contestedStay/);
  expect(html).toContain('party.device.contestedFollow{"name":"Mallory"}');
  const me = universalPartyManager.getMyPlayerId();
  const mine = { roomId: 'R', hostId: me, players: [] } as unknown as PartyRoomState;
  vi.spyOn(universalPartyManager, 'getRoomState').mockReturnValue(mine);
  expect(render()).toMatch(/MuiButton-contained[^>]*>party\.device\.contestedKeep/);
});
