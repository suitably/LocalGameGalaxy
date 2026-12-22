import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import {
  universalPartyManager as manager,
  type PartyRoomState,
} from '../logic/universalPartyManager';
import { PartyHostNotice } from './PartyHostNotice';

vi.mock('../hooks/useDeviceCode', () => ({
  useDeviceCode: (_: string, { key }: { key: string }) => key && `CODE-${key}`,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: object) => `${key}${values ? JSON.stringify(values) : ''}`,
  }),
}));

afterEach(() => vi.restoreAllMocks());
const render = () => renderToStaticMarkup(<PartyHostNotice roomId="R" />).replaceAll('&quot;', '"');
const roomOf = (hostId: string, ids: string[]) => {
  const players = ids.map((id) => ({ id, name: id.toUpperCase() }));
  const room = { roomId: 'R', hostId, players } as unknown as PartyRoomState;
  vi.spyOn(manager, 'getRoomState').mockReturnValue(room);
};

it('shows nothing while the host is clear', () => {
  expect(render()).toBe('');
});

it('offers to take over from a host that is gone', () => {
  roomOf('anna', ['anna', manager.getMyPlayerId()]);
  vi.spyOn(manager, 'canClaimHost').mockReturnValue(true);
  const html = render();
  expect(html).toContain('party.host.gone{"host":"ANNA"}');
  expect(html).toContain('party.host.takeOver');
});

it('names a second host in one line; staying is the main button', () => {
  roomOf('anna', ['anna', 'ben']);
  const rival = { id: 'ben', name: 'Ben', isDismissed: false };
  vi.spyOn(manager, 'contestedHost').mockReturnValue(rival);
  const html = render();
  expect(html).toContain('party.host.rival{"name":"Ben","host":"ANNA"}');
  expect(html).toMatch(/MuiButton-contained[^>]*>party\.host\.stay/);
  expect(html).toContain('party.host.follow{"name":"Ben"}');
  roomOf(manager.getMyPlayerId(), ['ben']);
  expect(render()).toMatch(/MuiButton-contained[^>]*>party\.host\.keep/);
});

it('lets a player who arrives choose by the codes; a screen only shows them', () => {
  vi.spyOn(manager, 'hostChoice').mockReturnValue([
    { id: 'anna', name: 'Anna', key: 'A' },
    { id: 'ben', name: 'Ben', key: '' },
  ]);
  roomOf('anna', ['anna', manager.getMyPlayerId()]);
  const html = render();
  expect(html).toContain('party.host.option{"name":"Anna","code":"CODE-A"}');
  expect(html).not.toContain('MuiButton-contained');
  // Nobody is followed before there is a code to compare.
  expect(html.match(/disabled=""/g)).toHaveLength(1);
  roomOf('anna', ['anna']);
  expect(render()).toContain('party.host.choiceScreen');
  expect(render()).not.toContain('party.host.follow');
});
