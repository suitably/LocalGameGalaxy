import { describe, expect, it } from 'vitest';
import { createMemoryTransport } from '../roomTransport';
import { generateSealKeyPair } from './sealCrypto';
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
const peer = (
  t: ReturnType<typeof createMemoryTransport>,
  id: string,
  isHost: boolean,
  keyPair?: Promise<CryptoKeyPair>,
): Peer =>
  new SealedRoomPeer(GAME, {
    transport: t,
    channel: 'c',
    playerId: id,
    isHost,
    initialState: { ids: [] },
    onChange: () => {},
    keyPair,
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

  it('follows a host that restarted, because it has the same key', async () => {
    const t = createMemoryTransport();
    const pair = generateSealKeyPair();
    const host = peer(t, 'h', true, pair);
    const guest = peer(t, 'a', false);
    host.start();
    guest.start();
    host.dispatch({ type: 'SEAT', ids: ['h', 'a'] });
    await settle(host, guest);
    expect(guest.current?.seat).toBe(1);

    host.stop();
    const restarted = peer(t, 'h', true, pair);
    restarted.start();
    restarted.dispatch({ type: 'SEAT', ids: ['h', 'a'] });
    await settle(restarted, guest);
    expect(guest.current?.seat).toBe(1);
    expect(guest.needsHello).toBe(false);
  });

  it('ignores late views of the replaced host run and duplicates after a restart', async () => {
    const t = createMemoryTransport();
    const sent: unknown[] = [];
    t.subscribe('c', (msg) => sent.push(msg));
    const host = peer(t, 'h', true);
    const views: number[] = [];
    const guest = new SealedRoomPeer(GAME, {
      keyPair: undefined,
      transport: t,
      channel: 'c',
      playerId: 'g',
      isHost: false,
      initialState: { ids: [] },
      onChange: (_view, rev) => views.push(rev),
      supported: false,
    });
    host.start();
    guest.start();
    host.dispatch({ type: 'SEAT', ids: ['h', 'x'] });
    host.dispatch({ type: 'SEAT', ids: ['h', 'x', 'y'] });
    await settle(host, guest);
    const late = sent.filter((m) => (m as { kind: string }).kind === 'views').at(-1);
    expect(guest.current?.players).toHaveLength(3);

    host.stop();
    const restarted = peer(t, 'h', true);
    restarted.start(); // fresh run at rev 0
    await settle(restarted, guest);
    expect(guest.current?.players).toHaveLength(0);
    t.publish('c', late);
    await settle(restarted, guest);
    expect(guest.current?.players).toHaveLength(0);
    expect(views.at(-1)).toBe(0);
  });

  it('a device that saw a run ahead of its clock hosts a newer run; late views stay rejected', async () => {
    const t = createMemoryTransport();
    const ahead = Date.now() + 3e9;
    const guest = (id: string) =>
      new SealedRoomPeer(GAME, {
        keyPair: undefined,
        transport: t,
        channel: 'c',
        playerId: id,
        isHost: false,
        initialState: { ids: [] },
        onChange: () => {},
        supported: false,
      });
    const other = guest('o');
    const next = guest('n');
    other.start();
    next.start();
    const old = (rev: number, ids: string[]) => ({
      kind: 'views',
      from: 'h',
      rev,
      epoch: ahead,
      table: { players: ids.map((id) => ({ id })), seat: null },
      seats: {},
    });
    t.publish('c', old(9, ['h']));
    await settle(other, next);
    expect(other.current?.players).toHaveLength(1);
    next.stop();
    const host = peer(t, 'n', true); // takes over at rev 0 with a clock behind the old host's
    host.start();
    await settle(host, other);
    expect(other.current?.players).toHaveLength(0);
    t.publish('c', old(10, ['h', 'x']));
    await settle(host, other);
    expect(other.current?.players).toHaveLength(0);
  });
});
