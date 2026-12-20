import { describe, expect, it } from 'vitest';
import { RoomStatePeer } from './roomPeer';
import { createMemoryTransport, getRoomTransport, setRoomTransportFactory } from './roomTransport';

type Sheet = Record<string, number>;
type Add = { player: string; n: number };
const reducer = (s: Sheet, a: Add): Sheet => ({ ...s, [a.player]: (s[a.player] ?? 0) + a.n });
const ownSheetOnly = (_s: Sheet, a: Add, from: string) => a.player === from;

function peer(
  transport: ReturnType<typeof createMemoryTransport>,
  playerId: string,
  isHost: boolean,
) {
  const seen: number[] = [];
  const p = new RoomStatePeer<Sheet, Add>({
    transport,
    channel: 'test_R1',
    playerId,
    isHost,
    reducer,
    authorize: ownSheetOnly,
    initialState: {},
    onChange: (h) => seen.push(h.rev),
  });
  return { p, seen };
}

describe('RoomStatePeer over an in-memory RoomTransport (#647 S4)', () => {
  it('host state reaches a guest with rev, and authorize guards foreign actions', () => {
    const t = createMemoryTransport();
    const host = peer(t, 'h', true);
    host.p.start();
    host.p.dispatch({ player: 'h', n: 2 });

    const guest = peer(t, 'g', false);
    guest.p.start(); // hello → host answers with rev 1
    expect(guest.p.isSynced).toBe(true);
    expect(guest.p.current).toEqual({ state: { h: 2 }, rev: 1 });

    guest.p.dispatch({ player: 'g', n: 5 });
    expect(host.p.current).toEqual({ state: { h: 2, g: 5 }, rev: 2 });
    expect(guest.p.current.rev).toBe(2);

    guest.p.dispatch({ player: 'h', n: 9 }); // not the guest's sheet
    expect(host.p.current.rev).toBe(2);
    expect(guest.seen).toEqual([1, 2]);
  });

  it('a guest ignores a stale state', () => {
    const t = createMemoryTransport();
    const guest = peer(t, 'g', false);
    guest.p.start();
    t.publish('test_R1', { kind: 'state', from: 'h', rev: 3, state: { h: 3 } });
    t.publish('test_R1', { kind: 'state', from: 'h', rev: 2, state: { h: 1 } });
    expect(guest.p.current).toEqual({ state: { h: 3 }, rev: 3 });
  });

  it('after a host restart, late states of the old run stay rejected and duplicates ignored', () => {
    const t = createMemoryTransport();
    const sent: unknown[] = [];
    t.subscribe('test_R1', (msg) => sent.push(msg));
    const host1 = peer(t, 'h', true);
    host1.p.start();
    const guest = peer(t, 'g', false);
    guest.p.start();
    host1.p.dispatch({ player: 'h', n: 1 });
    host1.p.dispatch({ player: 'h', n: 1 });
    const late = sent.at(-1); // host1's rev 2, delivered again after the restart
    host1.p.stop();

    const host2 = peer(t, 'h', true);
    host2.p.start(); // fresh run: rev 0, empty sheet
    expect(guest.p.current).toEqual({ state: {}, rev: 0 });
    host2.p.dispatch({ player: 'h', n: 7 });
    t.publish('test_R1', late);
    expect(guest.p.current).toEqual({ state: { h: 7 }, rev: 1 });

    const seenBefore = guest.seen.length;
    t.publish('test_R1', { kind: 'hello', from: 'x' }); // host2 re-sends rev 1: a duplicate
    t.publish('test_R1', late);
    expect(guest.seen.length).toBe(seenBefore);
  });

  it('getRoomTransport follows the factory and can be restored', () => {
    const t = createMemoryTransport();
    const before = getRoomTransport('R1');
    const restore = setRoomTransportFactory(() => t);
    expect(getRoomTransport('R1')).toBe(t);
    restore();
    expect(getRoomTransport('R1')).toBe(before);
  });
});
