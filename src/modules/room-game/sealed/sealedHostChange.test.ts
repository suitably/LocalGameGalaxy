import { afterEach, describe, expect, it } from 'vitest';
import {
  canContinueRoomGame,
  forgetRoomRole,
  releaseRoomPeers,
  setRoomRole,
} from '../roomPeerRegistry';
import type { RoomRole } from '../roomPeerRegistry';
import { createMemoryTransport } from '../roomTransport';
import { generateSealKeyPair, packPublicKey } from './sealCrypto';
import { retainSealedPeer } from './retainSealedPeer';
import { SealChannel } from './sealChannel';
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
  box?: { iv: string; data: string };
}

function table({ supported = true } = {}) {
  const t: Transport = createMemoryTransport();
  const sent: Sent[] = [];
  t.subscribe('c', (msg) => sent.push(msg as Sent));
  const pairs = new Map<string, Promise<CryptoKeyPair>>();
  const pairOf = (id: string) => {
    if (!pairs.has(id)) pairs.set(id, generateSealKeyPair());
    return pairs.get(id)!;
  };
  const known = async (id: string) => ({
    id,
    key: await packPublicKey((await pairOf(id)).publicKey),
  });
  /** What the party tells device `me` (`partyStandby.roleFor`); `before`: the previous host. */
  const roleOf = async (
    me: string,
    hostId: string,
    standbyId: string | null,
    before?: string,
  ): Promise<RoomRole> => {
    const to = me === hostId ? standbyId : me === before ? hostId : null;
    const from = me === hostId ? before : hostId;
    return {
      hostId,
      standbyId,
      mirrorTo: to ? await known(to) : null,
      mirrorFrom: from ? await known(from) : null,
    };
  };
  const make = (id: string, isHost: boolean): Peer => {
    const peer = new SealedRoomPeer(GAME, {
      transport: t,
      channel: 'c',
      playerId: id,
      isHost,
      initialState: { hostId: isHost ? id : '', ids: [], secret: '', moves: 0 },
      onChange: () => {},
      supported,
      keyPair: pairOf(id),
    });
    peer.start();
    return peer;
  };
  return {
    t,
    sent,
    make,
    pairOf,
    known,
    roleOf,
    mirrors: () => sent.filter((m) => m.kind === 'mirror'),
  };
}

const settle = async (...peers: Peer[]) => {
  for (let i = 0; i < 12; i++) for (const p of peers) await p.idle();
};

/** Host `h`, its chosen standby `s` and guest `g` in a running game. */
async function running(options?: { supported?: boolean }) {
  const room = table(options);
  const h = room.make('h', true);
  const s = room.make('s', false);
  const g = room.make('g', false);
  const all = [h, s, g];
  const devices: Record<string, Peer> = { h, s, g };
  /** The party names host and standby to the given devices (default: all). */
  const roles = async (host: string, standby: string | null, before?: string, to = 'hsg') => {
    const told = await Promise.all([...to].map((id) => room.roleOf(id, host, standby, before)));
    [...to].forEach((id, i) => devices[id].setRoomRole(told[i]));
  };
  await roles('h', 's');
  h.dispatch({ type: 'DEAL', ids: ['h', 's', 'g'], secret: 'pear' });
  h.dispatch({ type: 'MOVE' });
  await settle(...all);
  return { ...room, h, s, g, all, roles };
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
    const { h, s, g, roles } = await running();
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    expect(s.isHost).toBe(true);
    expect(s.current).toMatchObject({ hostId: 's', seat: 1, moves: 1 });
    g.dispatch({ type: 'MOVE' });
    await settle(s, g);
    expect(g.current).toMatchObject({ hostId: 's', seat: 2, moves: 2 });
    expect(g.needsHello).toBe(false);
  });

  it('a planned handover moves the game, and the old host plays on as a guest', async () => {
    const { h, s, g, all, roles } = await running();
    await roles('s', 'h', 'h');
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, true, false]);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(h.current).toMatchObject({ hostId: 's', seat: 0, moves: 2 });
    expect(g.current?.moves).toBe(2);
    // The new host chose the old one as its standby and hands the game back.
    await roles('h', null, 's');
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([true, false, false]);
    expect(s.current).toMatchObject({ hostId: 'h', moves: 2 });
  });

  it('hands the game over to a new room host that had no mirror before', async () => {
    const { g, all, roles } = await running();
    await roles('g', null, 'h');
    await settle(...all);
    expect(all.map((p) => p.isHost)).toEqual([false, false, true]);
    expect(g.current).toMatchObject({ hostId: 'g', moves: 1 });
  });

  it('an old host that reloads with an old game does not take the room back', async () => {
    const { h, s, g, make, roles, roleOf } = await running();
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    s.dispatch({ type: 'MOVE' });
    await settle(s, g);
    // Its run starts later, so its epoch is ahead until the party's host answers.
    const back = make('h', true);
    back.setRoomRole(await roleOf('h', 'h', null));
    await settle(back, s, g);
    back.setRoomRole(await roleOf('h', 's', null, 'h'));
    await settle(back, s, g);
    expect([back.isHost, s.isHost]).toEqual([false, true]);
    expect(g.current).toMatchObject({ hostId: 's', moves: 2 });
    expect(back.current).toMatchObject({ hostId: 's', seat: 0, moves: 2 });
  });

  it('does not go on from a mirror that is more than one step old', async () => {
    const { h, s, g, all, roles } = await running();
    // The host sends no mirrors any more, and the standby host has not heard of it.
    await roles('h', null, undefined, 'h');
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(s.canContinue).toBe(true);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(s.canContinue).toBe(false);
    h.stop();
    await roles('s', null, 'h', 's');
    await settle(s, g);
    expect(s.isHost).toBe(false);
  });

  it('kept peers follow the room role, also one set before they were created', async () => {
    const { make, roleOf } = table();
    // One registry for both devices here, so each peer is told its own role.
    setRoomRole('R', await roleOf('s', 'h', 's'));
    const h = retainSealedPeer('c|h', 'R', true, () => make('h', true));
    const s = retainSealedPeer('c|s', 'R', false, () => make('s', false));
    h.setRoomRole(await roleOf('h', 'h', 's'));
    h.dispatch({ type: 'DEAL', ids: ['h', 's'], secret: 'pear' });
    await settle(h, s);
    expect(s.canContinue).toBe(true);
    expect(canContinueRoomGame('R')).toBe(true);
    expect(canContinueRoomGame('OTHER')).toBe(false);
    h.stop();
    setRoomRole('R', await roleOf('s', 's', null, 'h'));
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

describe('sealed game: who can get or send a mirror', () => {
  it('the standby host drops its mirror when the host chooses another device or none', async () => {
    const { s, h, all, roles, mirrors } = await running();
    expect(s.canContinue).toBe(true);
    await roles('h', 'g');
    expect(s.canContinue).toBe(false);
    await settle(...all);
    expect(all.map((p) => p.canContinue)).toEqual([true, false, true]);
    const before = mirrors().length;
    await roles('h', null);
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    expect(all.map((p) => p.canContinue)).toEqual([true, false, false]);
    expect(mirrors()).toHaveLength(before);
  });

  it('a stopped peer keeps no mirror, one that is opened again does', async () => {
    const { s } = await running();
    s.start();
    expect(s.canContinue).toBe(true);
    s.stop();
    expect(s.canContinue).toBe(false);
  });

  it('a guest that says hello as the standby host cannot open the mirror', async () => {
    const { t, h, s, g, all, mirrors, known } = await running();
    const spoofed = new SealChannel(true);
    const key = await spoofed.publicKey();
    t.publish('c', { kind: 'hello', from: 's', key });
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    const { key: hostKey } = await known('h');
    for (const m of mirrors()) expect(await spoofed.openFromDevice(hostKey, m.box!)).toBeNull();
    await settle(...all);
    expect(s.canContinue).toBe(true);
    expect(g.canContinue).toBe(false);
  });

  it('the standby host ignores a mirror that the host did not seal, or that is an old one', async () => {
    const { t, h, s, g, all, pairOf, known, mirrors, roles } = await running();
    const old = mirrors()[0];
    h.dispatch({ type: 'MOVE' });
    await settle(...all);
    const forged = (from: string) => ({
      from,
      to: 's',
      channel: 'c',
      rev: 99,
      epoch: Date.now() + 1e9,
      state: { hostId: 'h', ids: ['g'], secret: 'forged', moves: 99 },
    });
    const guest = new SealChannel(true, pairOf('g'));
    const { key } = await known('s');
    for (const from of ['h', 'g']) {
      const box = await guest.sealForDevice(key, forged(from));
      t.publish('c', { kind: 'mirror', from, to: 's', box });
    }
    // The host's own box for another game.
    const host = new SealChannel(true, pairOf('h'));
    const other = await host.sealForDevice(key, { ...forged('h'), channel: 'other' });
    t.publish('c', { kind: 'mirror', from: 'h', to: 's', box: other });
    t.publish('c', old);
    await settle(...all);
    h.stop();
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    expect(s.isHost).toBe(true);
    expect(s.current).toMatchObject({ seat: 1, moves: 2 });
    expect(g.current).toMatchObject({ seat: 2, moves: 2 });
  });
});
