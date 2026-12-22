import { afterEach, describe, expect, it } from 'vitest';
import {
  canContinueRoomGame,
  forgetRoomRole,
  releaseRoomPeers,
  setRoomRole,
} from '../roomPeerRegistry';
import { createMemoryTransport } from '../roomTransport';
import { retainSealedPeer } from './retainSealedPeer';
import { SealedRoomPeer, type SealedGame } from './sealedRoomPeer';

interface State {
  hostId: string;
  ids: string[];
  secret: string;
  moves: number;
}
type Action = { type: 'DEAL'; ids: string[]; secret: string } | { type: 'MOVE' };
interface View {
  hostId: string;
  players: { id: string }[];
  seat: number | null;
  moves: number;
}

const GAME: SealedGame<State, Action, View> = {
  reducer: (state, action) =>
    action.type === 'DEAL'
      ? { ...state, ids: action.ids, secret: action.secret }
      : { ...state, moves: state.moves + 1 },
  allows: () => true,
  playerIds: (state) => state.ids,
  viewFor: ({ hostId, ids, moves }, seat) => ({
    hostId,
    players: ids.map((id) => ({ id })),
    seat,
    moves,
  }),
};

type Peer = SealedRoomPeer<State, Action, View>;
type Transport = ReturnType<typeof createMemoryTransport>;
interface Sent {
  kind: string;
  from: string;
  to?: string;
}

function table({ supported = true } = {}) {
  const t: Transport = createMemoryTransport();
  const sent: Sent[] = [];
  t.subscribe('c', (msg) => sent.push(msg as Sent));
  const make = (id: string, isHost: boolean): Peer => {
    const peer = new SealedRoomPeer(GAME, {
      transport: t,
      channel: 'c',
      playerId: id,
      isHost,
      initialState: { hostId: isHost ? id : '', ids: [], secret: '', moves: 0 },
      onChange: () => {},
      supported,
    });
    peer.start();
    return peer;
  };
  return { t, sent, make, mirrors: () => sent.filter((m) => m.kind === 'mirror') };
}

const settle = async (...peers: Peer[]) => {
  for (let i = 0; i < 12; i++) for (const p of peers) await p.idle();
};
const role = (hostId: string, ...standbyIds: string[]) => ({ hostId, standbyIds });

/** Host `h`, standby host `s` and guest `g` in a running game. */
async function running(options?: { supported?: boolean }) {
  const room = table(options);
  const h = room.make('h', true);
  const s = room.make('s', false);
  const g = room.make('g', false);
  const all = [h, s, g];
  for (const p of all) p.setRoomRole(role('h', 's'));
  h.dispatch({ type: 'DEAL', ids: ['h', 's', 'g'], secret: 'pear' });
  h.dispatch({ type: 'MOVE' });
  await settle(...all);
  return { ...room, h, s, g, all };
}

afterEach(() => {
  releaseRoomPeers('R');
  forgetRoomRole('R');
});

describe('sealed game: mirror to the standby host (ADR-0015)', () => {
  it('sends the state to the standby host only, sealed', async () => {
    const { mirrors, h, s, g } = await running();
    expect(mirrors().length).toBeGreaterThan(0);
    expect(mirrors().every((m) => m.to === 's')).toBe(true);
    expect(JSON.stringify(mirrors())).not.toContain('pear');
    expect([h.canContinue, s.canContinue, g.canContinue]).toEqual([true, true, false]);
    // The standby host still shows its own view only.
    expect(s.isHost).toBe(false);
    expect(s.current).not.toHaveProperty('secret');
  });

  it('never sends a mirror without sealing', async () => {
    const { mirrors, s } = await running({ supported: false });
    expect(mirrors()).toEqual([]);
    expect(s.canContinue).toBe(false);
  });

  it('the standby host goes on after the host is lost, with the guests at their seats', async () => {
    const { h, s, g } = await running();
    h.stop();
    s.setRoomRole(role('s'));
    g.setRoomRole(role('s'));
    await settle(s, g);
    expect(s.isHost).toBe(true);
    expect(s.current).toMatchObject({ hostId: 's', seat: 1, moves: 1 });
    g.dispatch({ type: 'MOVE' });
    await settle(s, g);
    expect(g.current).toMatchObject({ hostId: 's', seat: 2, moves: 2 });
    expect(g.needsHello).toBe(false);
  });

  it('a planned handover moves the game, and the old host plays on as a guest', async () => {
    const { h, s, g, all } = await running();
    for (const p of all) p.setRoomRole(role('s', 'h'));
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, true, false]);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(h.current).toMatchObject({ hostId: 's', seat: 0, moves: 2 });
    expect(g.current?.moves).toBe(2);
    // The old host is the standby host now and can take the game back.
    for (const p of all) p.setRoomRole(role('h', 's'));
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([true, false, false]);
    expect(s.current).toMatchObject({ hostId: 'h', moves: 2 });
  });

  it('hands the game over to a new room host that had no mirror before', async () => {
    const { g, all } = await running();
    for (const p of all) p.setRoomRole(role('g'));
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, false, true]);
    expect(g.current).toMatchObject({ hostId: 'g', moves: 1 });
  });

  it('an old host that reloads with an old game does not take the room back', async () => {
    const { h, s, g, make } = await running();
    h.stop();
    for (const p of [s, g]) p.setRoomRole(role('s'));
    await settle(s, g);
    s.dispatch({ type: 'MOVE' });
    await settle(s, g);
    // Its run starts later, so its epoch is ahead until the party's host answers.
    const back = make('h', true);
    back.setRoomRole(role('h'));
    await settle(back, s, g);
    back.setRoomRole(role('s'));
    await settle(back, s, g);
    expect([back.isHost, s.isHost]).toEqual([false, true]);
    expect(g.current).toMatchObject({ hostId: 's', moves: 2 });
    expect(back.current).toMatchObject({ hostId: 's', seat: 0, moves: 2 });
  });

  it('does not go on from a mirror that is more than one step old', async () => {
    const { h, s, g, all } = await running();
    // The standby host closed its host app: no mirrors any more.
    for (const p of all) p.setRoomRole(role('h'));
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(s.canContinue).toBe(true);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(s.canContinue).toBe(false);
    h.stop();
    s.setRoomRole(role('s'));
    await settle(s, g);
    expect(s.isHost).toBe(false);
  });

  it('kept peers follow the room role, also one set before they were created', async () => {
    const { make } = table();
    setRoomRole('R', role('h', 's'));
    const h = retainSealedPeer('c|h', 'R', true, () => make('h', true));
    const s = retainSealedPeer('c|s', 'R', false, () => make('s', false));
    h.dispatch({ type: 'DEAL', ids: ['h', 's'], secret: 'pear' });
    await settle(h, s);
    expect(s.canContinue).toBe(true);
    expect(canContinueRoomGame('R')).toBe(true);
    expect(canContinueRoomGame('OTHER')).toBe(false);
    h.stop();
    setRoomRole('R', role('s'));
    await settle(s);
    expect(s.isHost).toBe(true);
    // The page opens again on the new host: the same running game.
    expect(retainSealedPeer('c|s', 'R', true, () => make('s', true))).toBe(s);
  });

  it('a room host with nothing to go on from starts afresh', async () => {
    const { make } = table();
    const guest = retainSealedPeer('c|s', 'R', false, () => make('s', false));
    const fresh = retainSealedPeer('c|s', 'R', true, () => make('s', true));
    expect(fresh).not.toBe(guest);
    expect(fresh.isHost).toBe(true);
  });
});
