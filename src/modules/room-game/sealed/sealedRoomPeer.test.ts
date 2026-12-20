import { describe, expect, it } from 'vitest';
import { createMemoryTransport } from '../roomTransport';
import { SealedRoomPeer, type SealedGame } from './sealedRoomPeer';

interface State {
  ids: string[];
}
type Action = { type: 'SEAT'; ids: string[] };
interface View {
  players: { id: string }[];
  seat: number | null;
}

const GAME: SealedGame<State, Action, View> = {
  reducer: (_state, action) => ({ ids: action.ids }),
  allows: () => true,
  playerIds: (state) => state.ids,
  viewFor: (state, seat) => ({ players: state.ids.map((id) => ({ id })), seat }),
};

type Peer = SealedRoomPeer<State, Action, View>;
const peer = (t: ReturnType<typeof createMemoryTransport>, id: string, isHost: boolean): Peer =>
  new SealedRoomPeer(GAME, {
    transport: t,
    channel: 'c',
    playerId: id,
    isHost,
    initialState: { ids: [] },
    onChange: () => {},
  });
const settle = async (...peers: Peer[]) => {
  for (let i = 0; i < 6; i++) for (const p of peers) await p.idle();
};

describe('SealedRoomPeer', () => {
  it('a guest whose hello went out before the host listened still gets its seat', async () => {
    const t = createMemoryTransport();
    const guest = peer(t, 'a', false);
    guest.start();
    await settle(guest); // hello lost: no host yet
    const host = peer(t, 'h', true);
    host.start();
    await settle(host, guest);
    // The empty table arrives first: the guest shows it and counts as synced.
    expect(guest.current?.seat).toBeNull();
    expect(guest.needsHello).toBe(false);

    host.dispatch({ type: 'SEAT', ids: ['h', 'a'] });
    await settle(host, guest);
    expect(guest.current?.seat).toBe(1);
    expect(guest.needsHello).toBe(false);
  });

  it('asks again after the host restarted with a new key', async () => {
    const t = createMemoryTransport();
    const host = peer(t, 'h', true);
    const guest = peer(t, 'a', false);
    host.start();
    guest.start();
    host.dispatch({ type: 'SEAT', ids: ['h', 'a'] });
    await settle(host, guest);
    expect(guest.current?.seat).toBe(1);

    host.stop();
    const restarted = peer(t, 'h', true);
    restarted.start();
    restarted.dispatch({ type: 'SEAT', ids: ['h', 'a'] });
    await settle(restarted, guest);
    expect(guest.current?.seat).toBe(1);
    expect(guest.needsHello).toBe(false);
  });
});
