import { allowAll } from './authorize';
import { describe, expect, it } from 'vitest';
import { RoomStatePeer } from './roomPeer';
import { createMemoryTransport } from './roomTransport';
import { dropRoomSnapshot, loadRoomSnapshot, resumeFrom, saveRoomSnapshot } from './roomSnapshot';

type S = { hostId: string; n: number };
const reducer = (s: S, a: number): S => ({ ...s, n: s.n + a });

describe('room game resume after a host change', () => {
  it('takes the newest started copy and adopts it', () => {
    const a = { state: { hostId: 'h', n: 1 }, rev: 3 };
    const b = { state: { hostId: 'h', n: 2 }, rev: 5 };
    const fresh = { state: { hostId: '', n: 0 }, rev: 0 };
    const resumed = resumeFrom<S>([a, null, b, fresh], (s) => ({ ...s, hostId: 'g' }));
    expect(resumed).toEqual({ state: { hostId: 'g', n: 2 }, rev: 5 });
    expect(resumeFrom<S>([fresh, undefined])).toBeNull();
  });

  it('a snapshot is valid only for its channel and tag', () => {
    saveRoomSnapshot('R', 'kniffel_R', '42', { state: { hostId: 'h', n: 7 }, rev: 9 });
    expect(loadRoomSnapshot<S>('R', 'kniffel_R', '42')).toEqual({
      state: { hostId: 'h', n: 7 },
      rev: 9,
    });
    expect(loadRoomSnapshot<S>('R', 'kniffel_R', '43')).toBeNull();
    expect(loadRoomSnapshot<S>('R', 'knister_R', '42')).toBeNull();
  });

  it('a copy in its own slot neither replaces the game snapshot nor is replaced by it', () => {
    const slot = { prefix: 'test_slot_', maxChars: 200 };
    const game = { state: { hostId: 'h', n: 1 }, rev: 1 };
    const copy = { state: { hostId: 'h', n: 2 }, rev: 2 };
    saveRoomSnapshot('R2', 'game_R2', 't', game);
    saveRoomSnapshot('R2', 'copy_R2', 'c', copy, slot);
    expect(loadRoomSnapshot<S>('R2', 'game_R2', 't')).toEqual(game);
    expect(loadRoomSnapshot<S>('R2', 'copy_R2', 'c', slot)).toEqual(copy);
    dropRoomSnapshot('R2', slot);
    expect(loadRoomSnapshot<S>('R2', 'copy_R2', 'c', slot)).toBeNull();
    expect(loadRoomSnapshot<S>('R2', 'game_R2', 't')).toEqual(game);
  });

  it('keeps neither a copy over the cap nor the older one', () => {
    const slot = { prefix: 'test_cap_', maxChars: 120 };
    const small = { state: { hostId: 'h', n: 1 }, rev: 1 };
    saveRoomSnapshot('R3', 'c', 't', small, slot);
    saveRoomSnapshot('R3', 'c', 't', { state: { hostId: 'h'.repeat(200), n: 2 }, rev: 2 }, slot);
    expect(loadRoomSnapshot<S>('R3', 'c', 't', slot)).toBeNull();
  });

  it('a new host continues from the resumed state and guests keep it', () => {
    const t = createMemoryTransport();
    const saved: number[] = [];
    const guest = new RoomStatePeer<S, number>({
      transport: t,
      channel: 'c',
      playerId: 'x',
      isHost: false,
      reducer,
      initialState: { hostId: '', n: 0 },
      authorize: allowAll,
      onChange: () => {},
      persist: (h) => saved.push(h.rev),
    });
    guest.start();
    const host = new RoomStatePeer<S, number>({
      transport: t,
      channel: 'c',
      playerId: 'g',
      isHost: true,
      reducer,
      initialState: { hostId: '', n: 0 },
      initialHost: { state: { hostId: 'g', n: 2 }, rev: 5 },
      authorize: allowAll,
      onChange: () => {},
    });
    host.start();
    expect(guest.current).toEqual({ state: { hostId: 'g', n: 2 }, rev: 5 });
    host.dispatch(3);
    expect(guest.current.rev).toBe(6);
    expect(guest.current.state.n).toBe(5);
    expect(saved).toEqual([5, 6]);
  });

  it('the party host stays above an old host that comes back with a fresh game', () => {
    const t = createMemoryTransport();
    const make = (playerId: string, isHost: boolean) =>
      new RoomStatePeer<S, number>({
        transport: t,
        channel: 'c',
        playerId,
        isHost,
        reducer,
        authorize: allowAll,
        initialState: { hostId: '', n: 0 },
        onChange: () => {},
      });
    const host = make('s', true);
    const guest = make('g', false);
    host.setRoomRole({ hostId: 's', standbyId: null });
    host.start();
    guest.start();
    host.dispatch(4);
    make('h', true).start(); // a later run at rev 0
    expect(guest.current.state.n).toBe(4);
    host.dispatch(1);
    expect(guest.current.state.n).toBe(5);
  });
});
