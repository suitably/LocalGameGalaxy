import { allowAll } from './authorize';
import { describe, expect, it } from 'vitest';
import { RoomStatePeer } from './roomPeer';
import { createMemoryTransport, type RoomTransport } from './roomTransport';
import { loadRoomSnapshot, resumeFrom, saveRoomSnapshot } from './roomSnapshot';

const reducer = (s: number, a: number) => s + a;
const make = (
  t: RoomTransport,
  id: string,
  isHost: boolean,
  initialHost?: { state: number; rev: number; epoch?: number } | null,
) =>
  new RoomStatePeer<number, number>({
    transport: t,
    channel: 'c',
    playerId: id,
    isHost,
    reducer,
    initialState: 0,
    initialHost,
    authorize: allowAll,
    onChange: () => {},
  });
const state = (rev: number, epoch?: number) => ({
  kind: 'state',
  from: 'h',
  rev,
  state: rev,
  epoch,
});

describe('RoomStatePeer epochs (audit 3)', () => {
  it('one late state of a replaced host run does not lock a guest out of the live run', () => {
    const t = createMemoryTransport();
    const guest = new RoomStatePeer<number, number>({
      transport: t,
      channel: 'c',
      playerId: 'g',
      isHost: false,
      reducer,
      initialState: 0,
      authorize: allowAll,
      onChange: () => {},
    });
    guest.start();
    // Guest joins after the host restarted (live run, epoch 2000) ...
    t.publish('c', { kind: 'state', from: 'h', rev: 1, state: 1, epoch: 2000 });
    expect(guest.current.state).toBe(1);
    // ... then a late/retained state of the old run (epoch 1000, higher rev) arrives once ...
    t.publish('c', { kind: 'state', from: 'h', rev: 40, state: 40, epoch: 1000 });
    // ... and the live host goes on. The guest must follow the live run again.
    t.publish('c', { kind: 'state', from: 'h', rev: 2, state: 2, epoch: 2000 });
    t.publish('c', { kind: 'state', from: 'h', rev: 3, state: 3, epoch: 2000 });
    expect(guest.current.state).toBe(3);
  });

  it('(a, c) a newer run is never replaced and late states of the old run stay rejected', () => {
    const t = createMemoryTransport();
    const guest = make(t, 'g', false);
    guest.start();
    t.publish('c', state(3, 1000));
    t.publish('c', state(0, 2000));
    expect(guest.current).toEqual({ state: 0, rev: 0 });
    t.publish('c', state(9, 1000));
    t.publish('c', state(4, 1000));
    expect(guest.current.rev).toBe(0);
    t.publish('c', state(1, 2000));
    expect(guest.current.rev).toBe(1);
  });

  it('(b) follows a host that restarted at rev 0', () => {
    const t = createMemoryTransport();
    const guest = make(t, 'g', false);
    guest.start();
    const first = make(t, 'h', true);
    first.start();
    first.dispatch(5);
    first.stop();
    make(t, 'h2', true).start();
    expect(guest.current).toEqual({ state: 0, rev: 0 });
  });

  it('(d) states without epoch compare by rev only', () => {
    const t = createMemoryTransport();
    const guest = make(t, 'g', false);
    guest.start();
    t.publish('c', state(4));
    t.publish('c', state(2));
    expect(guest.current.rev).toBe(4);
    t.publish('c', state(5));
    expect(guest.current.rev).toBe(5);
  });

  it('(e) a guest taking over as host starts above the run it followed, even with a clock behind', () => {
    const t = createMemoryTransport();
    const ahead = Date.now() + 1e9; // the old host's clock runs far ahead of this device's
    const other = make(t, 'o', false);
    const guest = make(t, 'g', false);
    other.start();
    guest.start();
    t.publish('c', state(7, ahead));
    expect(other.current.rev).toBe(7);
    guest.stop();
    const host = make(t, 'g', true, resumeFrom([guest.current]));
    host.start();
    host.dispatch(1);
    expect(other.current).toEqual({ state: 8, rev: 8 });
  });

  it('(e) a host resuming from a snapshot starts above the run the snapshot came from', () => {
    const t = createMemoryTransport();
    const ahead = Date.now() + 2e9; // only known from the stored snapshot
    const other = make(t, 'o', false);
    other.start();
    t.publish('c', state(5, ahead));
    saveRoomSnapshot('R3', 'c', 'tag', { state: 5, rev: 5, epoch: ahead });
    const snap = loadRoomSnapshot<number>('R3', 'c', 'tag');
    expect(snap?.epoch).toBe(ahead);
    const host = make(t, 'n', true, resumeFrom([{ state: 1, rev: 1, epoch: ahead + 5 }, snap]));
    host.start();
    host.dispatch(2);
    expect(other.current).toEqual({ state: 7, rev: 6 });
  });
});
