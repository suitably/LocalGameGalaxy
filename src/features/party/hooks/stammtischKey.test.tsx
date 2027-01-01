// @vitest-environment happy-dom
/** #2520: a Stammtisch saved without the room's key is locked until an invite brought it, once. */
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { universalPartyManager, type PartyRoomState } from '../../../modules/party';
import { getRoomKey, setRoomKey } from '../../../modules/sync/roomKeys';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import { loadStammtische, saveStammtische, type StammtischRoom } from '../logic/stammtisch';
import { useOpenStammtisch } from './useOpenStammtisch';
import { useStammtisch } from './useStammtisch';

vi.mock(
  'mqtt',
  async () => (await import('../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const KEY = 'K'.repeat(43);
const room = (roomId: string): StammtischRoom => ({
  roomId,
  roomKey: null,
  name: 'Friday',
  playerId: 'ben',
  savedAt: 1,
});

async function render(Screen: () => null) {
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Screen />
      </MemoryRouter>,
    ),
  );
  return () => act(async () => root.unmount());
}

beforeEach(() => {
  fakeBroker.reset();
  localStorage.clear();
  sessionStorage.clear();
});

it('keeps the key an invite brings', async () => {
  saveStammtische([room('FRIDAY'), room('OTHER')]);
  const end = await render(() => {
    useStammtisch('FRIDAY', null);
    return null;
  });
  expect(loadStammtische().map((r) => r.roomKey)).toEqual([null, null]);
  await act(async () => setRoomKey('FRIDAY', KEY, 'session'));
  expect(loadStammtische().map((r) => r.roomKey)).toEqual([KEY, null]);
  await end();
});

it('keeps the key when the host has renamed the Stammtisch meanwhile', async () => {
  saveStammtische([room('FRIDAY')]);
  setRoomKey('FRIDAY', KEY, 'session');
  let renameTo: (name: string) => void = () => {};
  const end = await render(() => {
    const [name, setName] = useState('Friday');
    renameTo = setName;
    useStammtisch('FRIDAY', { stammtisch: name, players: [] } as unknown as PartyRoomState);
    return null;
  });
  await act(async () => renameTo('Saturday'));
  expect(loadStammtische()).toMatchObject([{ name: 'Saturday', roomKey: KEY }]);
  await end();
});

it("makes a new key only for this device's own room", async () => {
  universalPartyManager.setHostRoomCode('MYROOM');
  let open: (room: StammtischRoom) => void = () => {};
  const end = await render(() => {
    open = useOpenStammtisch();
    return null;
  });
  await act(async () => open(room('FRIDAY')));
  expect(getRoomKey('FRIDAY')).toBeNull();
  await act(async () => open(room('MYROOM')));
  expect(getRoomKey('MYROOM')).not.toBeNull();
  await end();
});
