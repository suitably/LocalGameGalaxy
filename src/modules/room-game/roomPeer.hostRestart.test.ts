import { allowAll } from './authorize';
import { describe, expect, it } from 'vitest';
import { RoomStatePeer } from './roomPeer';
import { createMemoryTransport } from './roomTransport';

const reducer = (s: number, a: number) => s + a;

describe('RoomStatePeer after the host restarts without a snapshot', () => {
  it('guests show the restarted host state again', () => {
    const t = createMemoryTransport();
    const make = (id: string, isHost: boolean, initialState = 0) => {
      const seen: number[] = [];
      const peer = new RoomStatePeer<number, number>({
        transport: t,
        channel: 'c',
        playerId: id,
        isHost,
        reducer,
        initialState,
        authorize: allowAll,
        onChange: (h) => seen.push(h.state),
      });
      peer.start();
      return peer;
    };
    const host1 = make('h', true);
    const guest = make('g', false);
    host1.dispatch(1);
    host1.dispatch(1);
    host1.dispatch(1);
    expect(guest.current.state).toBe(3);
    host1.stop();
    const host2 = make('h', true); // host reloaded, fresh state
    host2.dispatch(10);
    expect(guest.current.state).toBe(10);
  });
});
