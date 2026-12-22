import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { allowAll } from './authorize';
import { RoomStatePeer } from './roomPeer';
import { forgetRoomRole, releaseRoomPeers, retainRoomPeer, setRoomRole } from './roomPeerRegistry';
import { adoptHost, saveRoomSnapshot } from './roomSnapshot';
import { useRoomReducer } from './useRoomReducer';

const bus = vi.hoisted(() => ({ transport: null as unknown }));
vi.mock('./roomTransport', async (original) => {
  const actual = await original<typeof import('./roomTransport')>();
  bus.transport = actual.createMemoryTransport();
  return { ...actual, getRoomTransport: () => bus.transport };
});

type S = { hostId: string; n: number };
const initialState: S = { hostId: '', n: 0 };
const reducer = (s: S, by: number): S => ({ ...s, n: s.n + by });

type Game = ReturnType<typeof useRoomReducer<S, number>>;

/** Opens the game on device A and returns what its page shows. */
function openOnA(isHost: boolean): Game {
  const shown: { game?: Game } = {};
  const Page = () => {
    shown.game = useRoomReducer<S, number>({
      gameKey: 'g',
      roomId: 'R',
      playerId: 'a',
      isHost,
      reducer,
      authorize: allowAll,
      initialState,
      adoptState: (s) => adoptHost(s, 'a'),
    });
    return null;
  };
  renderToStaticMarkup(<Page />);
  // Effects do not run in this renderer: start the peer the page keeps.
  const key = `g_R|a|${isHost ? 'host' : 'guest'}`;
  retainRoomPeer<RoomStatePeer<S, number>>(key, 'R', () => {
    throw new Error('the page keeps no peer');
  }).start();
  return shown.game!;
}

const peer = (playerId: string, isHost: boolean, from?: RoomStatePeer<S, number>) => {
  const made = new RoomStatePeer<S, number>({
    transport: bus.transport as never,
    channel: 'g_R',
    playerId,
    isHost,
    reducer,
    authorize: allowAll,
    initialState,
    initialHost: from ? { ...from.current } : null,
    onChange: () => {},
  });
  made.start();
  return made;
};
const hosts = (hostId: string) => setRoomRole('R', { hostId, standbyId: null });

afterEach(() => {
  releaseRoomPeers('R');
  forgetRoomRole('R');
});

it.each(['opens the game as a guest', 'stays in the lobby'])(
  'A → B → A keeps every move while A %s',
  (between) => {
    hosts('a');
    const first = openOnA(true);
    const guest = peer('c', false);
    const b1 = peer('b', false);
    first.dispatch(1);
    expect(guest.current.state.n).toBe(1);

    b1.stop();
    hosts('b');
    if (between === 'opens the game as a guest') openOnA(false);
    const b2 = peer('b', true, b1);
    b2.dispatch(1);
    b2.dispatch(1);
    expect(guest.current.state.n).toBe(3);

    b2.stop();
    const b3 = peer('b', false);
    hosts('a');
    const again = openOnA(true);
    expect(again.state).toEqual({ hostId: 'a', n: 3 });
    again.dispatch(1);
    guest.dispatch(1);
    expect([openOnA(true).state.n, guest.current.state.n, b3.current.state.n]).toEqual([5, 5, 5]);
  },
);

it('resumes a new host from the slot it saves to (#1241)', () => {
  const slot = { prefix: 'test_resume_slot_', maxChars: 1000 };
  saveRoomSnapshot('S', 'g_S', 'tag', { state: { hostId: 'b', n: 5 }, rev: 4 }, slot);
  let shown = -1;
  const Page = () => {
    shown = useRoomReducer<S, number>({
      gameKey: 'g',
      roomId: 'S',
      playerId: 'a',
      isHost: true,
      reducer,
      authorize: allowAll,
      initialState,
      resumeTag: 'tag',
      resumeSlot: slot,
    }).state.n;
    return null;
  };
  renderToStaticMarkup(<Page />);
  expect(shown).toBe(5);
  releaseRoomPeers('S');
});
