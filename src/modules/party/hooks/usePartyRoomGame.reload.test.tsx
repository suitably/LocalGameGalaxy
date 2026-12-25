// @vitest-environment happy-dom
/** A dice game in a Stammtisch goes on after its page was reloaded (#1785). */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_PREFIXES, sessionStorageSafe, storage } from '../../../lib/storage';
import { createMemoryTransport, releaseRoomPeers, setRoomTransportFactory } from '../../room-game';
import { universalPartyManager } from '../logic/universalPartyManager';
import { usePartyRoomGame } from './usePartyRoomGame';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);
vi.mock('../../../context/headerLayoutContextCore', () => ({
  useHeaderLayout: () => ({ setHomeAction: () => {} }),
}));
vi.mock('../../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

interface State {
  dealt: boolean;
  moves: number;
}
type Action = 'DEAL' | 'MOVE';

const INITIAL: State = { dealt: false, moves: 0 };
const reducer = (state: State, action: Action): State =>
  action === 'DEAL' ? { dealt: true, moves: 0 } : { ...state, moves: state.moves + 1 };
const allow = () => true;
const needsStart = (state: State) => !state.dealt;
const start = (): Action => 'DEAL';
const roomId = 'STAMM1';

async function openPage() {
  let game!: { state: State; rev: number; dispatch: (action: Action) => void };
  function Page() {
    game = usePartyRoomGame<State, Action>({
      gameKey: 'test',
      roomId,
      reducer,
      authorize: allow,
      initialState: INITIAL,
      needsStart,
      start,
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
    shown: () => ({ state: game.state, rev: game.rev }),
    move: () => act(async () => game.dispatch('MOVE')),
    close: async () => {
      await act(async () => root.unmount());
      releaseRoomPeers(roomId);
    },
  };
}

/** The room as this device stored it; the manager itself starts empty, as after a reload. */
function storeRoom(statusAt: number) {
  const myId = universalPartyManager.getMyPlayerId();
  storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, {
    roomId,
    hostId: myId,
    status: 'in_game',
    statusAt,
    players: [{ id: myId, name: 'Ann', slot: 0 }],
    stammtisch: 'Friday',
  });
  sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`, myId);
}

describe('a room game after a reload of the host page', () => {
  let restore = () => {};
  beforeEach(() => {
    const transport = createMemoryTransport();
    restore = setRoomTransportFactory(() => transport);
  });
  afterEach(() => {
    universalPartyManager.leaveParty(roomId);
    storage.remove(`${STORAGE_PREFIXES.ROOM_GAME_SNAPSHOT}${roomId}`);
    restore();
  });

  /** Plays one move, reloads (the stored room may have changed meanwhile) and opens the page again. */
  async function playAndReload(statusAt = 5) {
    storeRoom(5);
    const first = await openPage();
    await first.move();
    const before = first.shown();
    expect(before.state).toEqual({ dealt: true, moves: 1 });
    await first.close();
    const kept = storage.getJson(`${STORAGE_PREFIXES.ROOM_GAME_SNAPSHOT}${roomId}`, null);
    universalPartyManager.leaveParty(roomId); // the manager of the closed page is gone
    storage.setJson(`${STORAGE_PREFIXES.ROOM_GAME_SNAPSHOT}${roomId}`, kept);
    storeRoom(statusAt);
    const second = await openPage();
    const after = second.shown();
    await second.close();
    return { before, after };
  }

  it('goes on where it was in a Stammtisch', async () => {
    const { before, after } = await playAndReload();
    expect(after).toEqual(before);
  });

  it('does not bring back an older game of the room', async () => {
    const { after } = await playAndReload(9);
    expect(after.state).toEqual({ dealt: true, moves: 0 });
  });
});
