import { describe, expect, it, vi } from 'vitest';
import type { SyncMailbox } from '../sync';
import { setRoomStar } from './roomStar';
import { createStarAwareMailbox } from './starAwareMailbox';

type Msg = { kind: 'snap' | 'ping'; n: number };
const isMsg = (msg: unknown): msg is Msg =>
  typeof msg === 'object' && msg !== null && 'kind' in msg && 'n' in msg;

/** A mailbox that records publishes; `deliver` simulates a message from another device. */
function fakeMailbox() {
  const published: [string, Msg][] = [];
  const listeners = new Map<string, Set<(m: Msg, c: string, t: number) => void>>();
  const mailbox: SyncMailbox<Msg> = {
    publish(channel, msg) {
      published.push([channel, msg]);
      return Promise.resolve(true);
    },
    subscribe(channel, fn) {
      const set = listeners.get(channel) ?? new Set();
      set.add(fn);
      listeners.set(channel, set);
      return () => set.delete(fn);
    },
  };
  const deliver = (channel: string, msg: Msg) =>
    [...(listeners.get(channel) ?? [])].forEach((fn) => fn(msg, channel, 1));
  return { mailbox, published, deliver };
}

describe('star-aware mailbox', () => {
  it('passes through to the mailbox while the room has no star', async () => {
    const { mailbox, published, deliver } = fakeMailbox();
    const aware = createStarAwareMailbox({ mailbox, roomOf: (c) => `M1${c}`, isMessage: isMsg });
    const got = vi.fn();
    const stop = aware.subscribe('ch', got);
    await expect(aware.publish('ch', { kind: 'ping', n: 1 })).resolves.toBe(true);
    deliver('ch', { kind: 'ping', n: 2 });
    expect(published).toEqual([['ch', { kind: 'ping', n: 1 }]]);
    expect(got.mock.calls.map((call) => call.slice(0, 2))).toEqual([
      [{ kind: 'ping', n: 2 }, 'ch'],
    ]);
    stop();
    deliver('ch', { kind: 'ping', n: 3 });
    expect(got).toHaveBeenCalledTimes(1);
  });

  it('sends a linked guest’s messages over the star only and drops foreign shapes', () => {
    const { mailbox, published } = fakeMailbox();
    const aware = createStarAwareMailbox({ mailbox, roomOf: () => 'M2', isMessage: isMsg });
    const sent: unknown[] = [];
    let fromHost: (data: unknown) => void = () => undefined;
    const link = {
      send: (data: unknown) => sent.push(data),
      onMessage: (fn: (data: unknown) => void) => {
        fromHost = fn;
        return () => undefined;
      },
    };
    const got = vi.fn();
    aware.subscribe('ch', got);
    setRoomStar('M2', { role: 'guest', link, selfId: 'anna', isOpen: () => true });

    void aware.publish('ch', { kind: 'ping', n: 1 });
    expect(sent).toEqual([{ type: 'room', channel: 'ch', msg: { kind: 'ping', n: 1 } }]);
    expect(published).toEqual([]);
    expect(got).not.toHaveBeenCalled(); // no echo: the caller's BroadcastChannel does that

    fromHost({ type: 'room', channel: 'ch', msg: { kind: 'snap', n: 2 } });
    fromHost({ type: 'room', channel: 'ch', msg: { other: true } });
    expect(got.mock.calls.map((call) => call[0])).toEqual([{ kind: 'snap', n: 2 }]);
    setRoomStar('M2', null);
  });

  it('tells that a broker is back, or a guest’s link instead while it has one (#2121)', () => {
    const { mailbox } = fakeMailbox();
    let brokerBack = () => {};
    const onBack = (listener: () => void) => {
      brokerBack = listener;
      return () => (brokerBack = () => {});
    };
    const aware = createStarAwareMailbox({
      mailbox: { ...mailbox, onBack },
      roomOf: () => 'M3',
      isMessage: isMsg,
    });
    const back = vi.fn();
    const stop = aware.onBack('ch', back);
    brokerBack();
    expect(back).toHaveBeenCalledTimes(1);

    const link = { send: vi.fn(), onMessage: () => () => undefined };
    setRoomStar('M3', { role: 'guest', link, selfId: 'anna', isOpen: () => true });
    expect(back).toHaveBeenCalledTimes(2);
    brokerBack();
    expect(back).toHaveBeenCalledTimes(2);

    setRoomStar('M3', null);
    stop();
    brokerBack();
    setRoomStar('M3', { role: 'guest', link, selfId: 'anna', isOpen: () => true });
    expect(back).toHaveBeenCalledTimes(2);
    setRoomStar('M3', null);
  });
});
