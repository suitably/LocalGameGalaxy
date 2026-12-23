// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { universalPartyManager } from '../../modules/party';
import { MelodiqConnection } from './MelodiqConnection';

vi.mock(
  'mqtt',
  async () => (await import('../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
vi.mock('./audio/webRTCContextCore', () => ({
  useWebRTC: () => ({ partyId: 'MYROOM', activeTrackerUrls: [], peers: [] }),
}));
vi.mock('./components/connect/ConnectionOptions', () => ({ ConnectionOptions: () => null }));
vi.mock('./components/connect/ConnectedPhones', () => ({ ConnectedPhones: () => null }));
vi.mock('../../features/party/components/PartyShareCard', () => ({
  PartyShareCard: ({ lobby }: { lobby: { shareUrl: string } }) => <a href={lobby.shareUrl}>in</a>,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const seen = {} as { navigate: NavigateFunction };
const Page = ({ shown }: { shown: boolean }) => {
  const navigate = useNavigate();
  useEffect(() => void (seen.navigate = navigate));
  return shown ? <MelodiqConnection /> : null;
};
const box = document.createElement('div');
let root = createRoot(box);
const render = (shown: boolean) =>
  act(() =>
    root.render(
      <MemoryRouter initialEntries={['/games/melodiq']}>
        <Page shown={shown} />
      </MemoryRouter>,
    ),
  );
const invite = () => box.querySelector('a')?.getAttribute('href') ?? '';
const openAgain = () => box.querySelector<HTMLButtonElement>('button.MuiButton-contained');

beforeEach(() => {
  storage.set(STORAGE_KEYS.HOST_ROOM_CODE, 'MYROOM');
  root = createRoot(box);
  render(false);
  render(true);
});
afterEach(() => {
  act(() => root.unmount());
  universalPartyManager.leaveParty('MYROOM');
});

describe('"Connect phones" (#1268)', () => {
  it('opens the party room of this device and shows its invite', () => {
    expect(universalPartyManager.getRoomState()).toMatchObject({ activeGame: 'melodiq' });
    expect(invite()).toContain('/party#/party?room=MYROOM&key=');
    expect(openAgain()).toBeNull();
  });

  it('kept in the background while the host ended the game: offers to open the room again', () => {
    universalPartyManager.returnToLobby('MYROOM');
    act(() => void seen.navigate('/games/melodiq')); // the hub's tile
    expect(universalPartyManager.getRoomState()).toMatchObject({ status: 'lobby' });
    expect(invite()).toBe('');

    act(() => openAgain()!.click());
    expect(universalPartyManager.getRoomState()).toMatchObject({ activeGame: 'melodiq' });
    expect(invite()).toContain('room=MYROOM');
  });
});
