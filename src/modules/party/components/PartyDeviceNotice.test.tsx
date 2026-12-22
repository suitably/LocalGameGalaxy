import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { releaseRoomPeers, retainRoomPeer } from '../../room-game';
import { universalPartyManager } from '../logic/universalPartyManager';
import { PartyDeviceNotice } from './PartyDeviceNotice';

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
  const ben = { id: 'ben', name: 'Ben', key: 'k', code: 'K7PM-4QXA' };
  vi.spyOn(universalPartyManager, 'unknownDevices').mockReturnValue([ben]);
  const html = render();
  expect(html).toContain('party.device.question{"name":"Ben","code":"K7PM-4QXA"}');
  expect(html).toMatch(/MuiButton-contained[^>]*>party\.device\.refuse</);
  expect(html).toContain('party.device.allow');
});

it('tells a refused device that the host does not recognize it', () => {
  retainRoomPeer('game', 'R', () => ({ stop: () => {}, isRefused: true }));
  expect(render()).toContain('party.device.refusedTitle');
});
