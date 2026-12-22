// @vitest-environment happy-dom
/** The hook's wiring of a kept game: what a host's page shows after a reload (#1249). */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_PREFIXES, sessionStorageSafe, storage } from '../../../lib/storage';
import { createMemoryTransport, releaseRoomPeers, setRoomTransportFactory } from '../../room-game';
import type { SealedGame } from '../../room-game/sealed';
import type { SealedKeep } from '../logic/sealedGameKeep';
import { universalPartyManager } from '../logic/universalPartyManager';
import { useSealedPartyGame } from './useSealedPartyGame';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);
vi.mock('../../../context/headerLayoutContextCore', () => ({
  useHeaderLayout: () => ({ setHomeAction: () => {} }),
}));
vi.mock('../../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

interface State {
  moves: number;
}

const GAME: SealedGame<State, 'MOVE', State> = {
  reducer: (state) => ({ moves: state.moves + 1 }),
  allows: () => true,
  playerIds: () => [],
  viewFor: (state) => state,
};
const KEEP: SealedKeep<State> = {
  isState: (value): value is State => typeof (value as State | null)?.moves === 'number',
  forKeeping: (state) => state,
};
const INITIAL: State = { moves: 0 };
const roomId = 'KEEP01';

async function openPage() {
  let game!: { view: State | null; dispatch: (a: 'MOVE') => void };
  function Page() {
    game = useSealedPartyGame({
      gameKey: 'test',
      roomId,
      game: GAME,
      initialState: INITIAL,
      keep: KEEP,
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Page />
      </MemoryRouter>,
    ),
  );
  return {
    view: () => game.view,
    move: () => act(async () => game.dispatch('MOVE')),
    /** A reload: the page and the peer it kept are gone, storage stays. */
    reload: async () => {
      await act(async () => root.unmount());
      releaseRoomPeers(roomId);
    },
  };
}

describe('a sealed game after a reload of the host page', () => {
  const hostKey = `${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`;
  let restore = () => {};

  beforeEach(() => {
    const transport = createMemoryTransport();
    restore = setRoomTransportFactory(() => transport);
    const myId = universalPartyManager.getMyPlayerId();
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, {
      roomId,
      hostId: myId,
      status: 'in_game',
      statusAt: 5,
      players: [{ id: myId, name: 'Ann', slot: 0 }],
    });
    sessionStorageSafe.set(hostKey, myId);
  });

  afterEach(() => {
    universalPartyManager.leaveParty(roomId);
    restore();
  });

  it.each([
    { how: 'created the room', createdIt: true },
    { how: 'got it by handover or takeover', createdIt: false },
  ])('goes on for a host that $how', async ({ createdIt }) => {
    const first = await openPage();
    await first.move();
    await vi.waitFor(() => expect(first.view()).toEqual({ moves: 1 }));
    await first.reload();
    // Only the device that created the room has the creator's session key.
    if (!createdIt) sessionStorageSafe.remove(hostKey);

    const second = await openPage();
    expect(second.view()).toEqual({ moves: 1 });
    await second.reload();
  });
});
