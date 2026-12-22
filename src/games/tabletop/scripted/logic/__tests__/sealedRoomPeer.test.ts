import { describe, expect, it } from 'vitest';
import { createMemoryTransport, type RoomRole } from '../../../../../modules/room-game';
import { generateSealKeyPair, packPublicKey } from '../../../../../modules/room-game/sealed';
import { SealedRoomPeer } from '../sealedRoomPeer';
import { allowedFromPacket, helperNamesBySeat, seatPacket } from '../sealedViews';
import { emptySession, sessionAllows, sessionReducer, type SessionState } from '../session';

const players = [
  { id: 'h', name: 'Host' },
  { id: 'a', name: 'Ann' },
  { id: 'b', name: 'Bob' },
];
const started = (): SessionState =>
  sessionReducer(emptySession('schwimmen'), {
    type: 'START',
    scriptId: 'schwimmen',
    players,
    seed: 7,
  });

function peer(
  t: ReturnType<typeof createMemoryTransport>,
  id: string,
  isHost: boolean,
  supported = true,
  keyPair?: Promise<CryptoKeyPair>,
) {
  const p = new SealedRoomPeer({
    keyPair,
    transport: t,
    channel: 'c',
    playerId: id,
    isHost,
    initialState: isHost ? started() : emptySession('schwimmen'),
    onChange: () => {},
    supported,
  });
  return p;
}
const settle = async (...peers: SealedRoomPeer[]) => {
  for (let i = 0; i < 4; i++) for (const p of peers) await p.idle();
};
const handOf = (state: SessionState, seat: number) => seatPacket(state, seat).view!.hand;

describe('SealedRoomPeer', () => {
  it('each seat gets only its own hand, the wire never carries the others', async () => {
    const t = createMemoryTransport();
    const wire: string[] = [];
    t.subscribe('c', (m) => wire.push(JSON.stringify(m)));
    const host = peer(t, 'h', true);
    host.start();
    const a = peer(t, 'a', false);
    const b = peer(t, 'b', false);
    a.start();
    b.start();
    await settle(host, a, b);
    const state = started();
    expect(a.current?.view?.hand).toEqual(handOf(state, 1));
    expect(b.current?.view?.hand).toEqual(handOf(state, 2));
    const views = wire.filter((m) => m.includes('"kind":"views"')).join('');
    for (const card of [...handOf(state, 1), ...handOf(state, 2)]) {
      expect(views).not.toContain(`"${card}"`);
    }
  });

  it('refuses a move for another seat and applies an own one on the host', async () => {
    const t = createMemoryTransport();
    const host = peer(t, 'h', true);
    host.start();
    const a = peer(t, 'a', false);
    a.start();
    await settle(host, a);
    a.dispatch({ type: 'END' });
    a.dispatch({ type: 'MOVE', seat: 2, move: { kind: 'action', id: 'x' } });
    await settle(host, a);
    expect(host.current?.step).toBe(0);
    expect(host.current?.view).not.toBeNull();
  });

  it('without WebCrypto a seat still only receives its own packet', async () => {
    const t = createMemoryTransport();
    const host = peer(t, 'h', true, false);
    host.start();
    const a = peer(t, 'a', false, false);
    a.start();
    await settle(host, a);
    expect(a.current?.view?.hand).toEqual(handOf(started(), 1));
  });

  it('allowedFromPacket uses host hints for single picks and trusts bigger ones', () => {
    const packet = { players, step: 0, view: null, hints: ['x'] };
    expect(allowedFromPacket(packet)({ kind: 'action', id: 'go' })).toBe(true);
    const one = { ...packet, view: { select: 'one' } as never };
    expect(allowedFromPacket(one)({ kind: 'cards', cards: ['x'] })).toBe(true);
    expect(allowedFromPacket(one)({ kind: 'cards', cards: ['y'] })).toBe(false);
  });
});

describe('help for one player (issue #1162)', () => {
  const table = async (supported = true) => {
    const t = createMemoryTransport();
    const wire: string[] = [];
    t.subscribe('c', (m) => wire.push(JSON.stringify(m)));
    const host = peer(t, 'h', true, supported);
    host.start();
    const a = peer(t, 'a', false, supported);
    const b = peer(t, 'b', false, supported);
    /** A family member without a seat. */
    const c = peer(t, 'c', false, supported);
    for (const p of [a, b, c]) p.start();
    await settle(host, a, b, c);
    const all = () => settle(host, a, b, c);
    return { host, a, b, c, wire, all };
  };
  const grant = (playerId: string, id: string | null) =>
    ({ type: 'HELP', playerId, helper: id ? { id, name: id.toUpperCase() } : null }) as const;

  it('gives the helper, and nobody else, the helped hand until it is taken back', async () => {
    const { a, b, c, host, wire, all } = await table();
    a.dispatch(grant('a', 'c'));
    await all();
    expect(c.helped.a?.view?.hand).toEqual(handOf(started(), 1));
    expect(b.helped).toEqual({});
    expect(host.helped).toEqual({});
    expect(b.current?.helpers).toEqual({ a: { id: 'c', name: 'C' } });
    expect(helperNamesBySeat(players, b.current?.helpers)).toEqual([undefined, 'C', undefined]);
    for (const card of handOf(started(), 1)) {
      expect(wire.join('')).not.toContain(`"${card}"`);
    }
    a.dispatch(grant('a', null));
    await all();
    expect(c.helped).toEqual({});
  });

  it('a forged grant shows the hand to nobody, and no other phone can pose as the helper', async () => {
    const t = createMemoryTransport();
    const [host, a, b, c] = ['h', 'a', 'b', 'c'].map((id) => peer(t, id, id === 'h'));
    for (const p of [host, a, b, c]) p.start();
    await settle(host, a, b, c);
    t.publish('c', { kind: 'action', from: 'a', action: grant('a', 'c') });
    // Another phone that says it is `a`.
    const posing = peer(t, 'a', false);
    posing.start();
    await settle(host, a, b, c, posing);
    posing.dispatch(grant('a', 'c'));
    await settle(host, a, b, c, posing);
    expect([c.helped, b.current?.helpers, posing.current]).toEqual([{}, undefined, null]);

    a.dispatch(grant('a', 'b'));
    const helper = peer(t, 'b', false);
    helper.start();
    await settle(host, a, b, c, helper);
    expect(b.helped.a?.view?.hand).toEqual(handOf(started(), 1));
    expect([helper.helped, helper.isRefused]).toEqual([{}, true]);
  });

  it('works for the host as helper and without sealing', async () => {
    const { a, host, b, all } = await table(false);
    a.dispatch(grant('a', 'h'));
    b.dispatch(grant('b', 'a'));
    await all();
    expect(host.helped.a?.view?.hand).toEqual(handOf(started(), 1));
    expect(a.helped.b?.view?.hand).toEqual(handOf(started(), 2));
  });

  it('only the helped player grants help', () => {
    const state = started();
    expect(sessionAllows(state, grant('a', 'h'), 'h', 'h')).toBe(false);
    expect(sessionAllows(state, grant('a', 'b'), 'b', 'h')).toBe(false);
    expect(sessionAllows(state, grant('a', 'b'), 'a', 'h')).toBe(true);
  });

  it('lets the helper move for that seat only', () => {
    const helped = sessionReducer(started(), grant('a', 'c'));
    const move = (seat: number) =>
      ({ type: 'MOVE', seat, move: { kind: 'action', id: 'x' } }) as const;
    expect(sessionAllows(started(), move(1), 'c', 'h')).toBe(false);
    expect(sessionAllows(helped, move(1), 'c', 'h')).toBe(true);
    expect(sessionAllows(helped, move(2), 'c', 'h')).toBe(false);
  });

  it('ends with the match and never names the player themselves', () => {
    const state = started();
    expect(sessionReducer(state, grant('a', 'a'))).toBe(state);
    expect(sessionReducer(state, grant('zz', 'a'))).toBe(state);
    const helped = sessionReducer(state, grant('a', 'c'));
    expect(sessionReducer(helped, { type: 'END' }).helpers).toBeUndefined();
  });
});

it('a handover keeps the hands, and the help between players (#1147)', async () => {
  const t = createMemoryTransport();
  const pairs = { h: generateSealKeyPair(), b: generateSealKeyPair() };
  const known = async (id: 'h' | 'b') => ({
    id,
    key: await packPublicKey((await pairs[id]).publicKey),
  });
  const host = peer(t, 'h', true, true, pairs.h);
  const a = peer(t, 'a', false);
  const b = peer(t, 'b', false, true, pairs.b);
  const all = [host, a, b];
  for (const p of all) p.start();
  await settle(...all);
  a.dispatch({ type: 'HELP', playerId: 'a', helper: { id: 'b', name: 'B' } });
  b.dispatch({ type: 'HELP', playerId: 'b', helper: { id: 'h', name: 'H' } });
  await settle(...all);

  const role: RoomRole = { hostId: 'b', standbyId: null };
  host.setRoomRole({ ...role, mirrorTo: await known('b') });
  a.setRoomRole(role);
  b.setRoomRole({ ...role, mirrorFrom: await known('h') });
  for (let i = 0; i < 5; i++) await settle(...all);

  expect(all.map((p) => p.isHost)).toEqual([false, false, true]);
  expect(all.map((p) => p.current?.view?.hand)).toEqual(
    [0, 1, 2].map((seat) => handOf(started(), seat)),
  );
  // The new host helps Ann and is helped by the old host.
  expect(b.helped.a?.view?.hand).toEqual(handOf(started(), 1));
  expect(host.helped.b?.view?.hand).toEqual(handOf(started(), 2));
  expect(a.helped).toEqual({});
});
