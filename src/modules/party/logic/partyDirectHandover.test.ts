import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { formatDirectJoin } from '../../../lib/webrtc/logic/directJoin';
import {
  HANDOVER_GRACE_MS,
  LISTENER_RETRY_MS,
  watchPartyDirectHandover,
} from './partyDirectHandover';
import {
  closePartyDirectLinks,
  currentPartyDirectGuest,
  currentPartyDirectHost,
  openPartyDirectHost,
  recallPartyDirectJoin,
  startPartyDirectGuest,
} from './partyDirectLinks';
import type { PartyRoomState } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const HASH = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const MINE: DirectJoin = { addresses: ['192.168.1.20'], port: 47800, certHash: HASH };
const THEIRS: DirectJoin = { addresses: ['192.168.1.30'], port: 47800, certHash: HASH };
const ACCESS = { join: MINE, controlUrl: 'ws://127.0.0.1:41234/host?token=tttttttttttttttttttt' };

class QuietSocket {
  close(): void {}
  send(): void {}
  addEventListener(): void {}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const state = (hostId: string, hostJoins: Record<string, DirectJoin> = {}): PartyRoomState =>
  ({
    roomId: 'room1',
    hostId,
    players: ['anna', 'ben', 'cleo'].map((id) => ({
      id,
      hostJoin: hostJoins[id] ? (formatDirectJoin(hostJoins[id]) ?? undefined) : undefined,
    })),
  }) as unknown as PartyRoomState;

function setup(myId: string, hostId: string | null, access: typeof ACCESS | null) {
  let listener: ((s: PartyRoomState) => void) | null = null;
  const setHostJoin = vi.fn();
  /** Scheduled delays; the old host's grace period runs at once, a retry only by `retry()`. */
  const delays: number[] = [];
  const retries: (() => void)[] = [];
  const found = { access };
  const stop = watchPartyDirectHandover({
    roomId: 'room1',
    myId,
    hostId,
    onState: (next) => {
      listener = next;
      return () => {
        listener = null;
      };
    },
    setHostJoin,
    findListener: () => Promise.resolve(found.access),
    schedule: (run, ms) => {
      delays.push(ms);
      if (ms === HANDOVER_GRACE_MS) run();
      else retries.push(run);
      return () => undefined;
    },
  });
  return {
    stop,
    setHostJoin,
    delays,
    found,
    retry: () => retries.splice(0).forEach((run) => run()),
    emit: (next: PartyRoomState) => listener?.(next),
  };
}

beforeEach(() => {
  vi.stubGlobal('RTCPeerConnection', function RTCPeerConnection() {
    throw new Error('no WebRTC in this test');
  });
  vi.stubGlobal('WebSocket', QuietSocket);
});

afterEach(() => {
  closePartyDirectLinks();
  vi.unstubAllGlobals();
});

describe('watchPartyDirectHandover', () => {
  it('announces this device as a standby host when its server has a listener', async () => {
    const withListener = setup('ben', 'anna', ACCESS);
    await settle();
    expect(withListener.setHostJoin).toHaveBeenCalledWith(formatDirectJoin(MINE));
    withListener.stop();
    expect(withListener.setHostJoin).toHaveBeenLastCalledWith(null);

    const without = setup('ben', 'anna', null);
    await settle();
    expect(without.setHostJoin).toHaveBeenCalledWith(null);
  });

  it('opens its own listener when it becomes the host', async () => {
    const watch = setup('ben', 'anna', ACCESS);
    startPartyDirectGuest('room1', 'ben', THEIRS);
    watch.emit(state('ben'));
    await settle();
    expect(currentPartyDirectHost('room1')?.join).toEqual(MINE);
    expect(currentPartyDirectGuest('room1')).toBeNull();
    expect(recallPartyDirectJoin('room1')).toBeNull();
  });

  it('follows the room to the new host listener and stops hosting', async () => {
    const watch = setup('anna', 'anna', ACCESS);
    openPartyDirectHost('room1', 'anna', ACCESS);
    watch.emit(state('ben', { ben: THEIRS }));
    await settle();
    expect(currentPartyDirectHost('room1')).toBeNull();
    expect(recallPartyDirectJoin('room1')).toEqual(THEIRS);
    expect(currentPartyDirectGuest('room1')).not.toBeNull();
    // The old host closed its side only after the grace period.
    expect(watch.delays).toEqual([HANDOVER_GRACE_MS]);
  });

  it('keeps a guest connection that already goes to the new host listener', async () => {
    const watch = setup('cleo', 'anna', null);
    const link = startPartyDirectGuest('room1', 'cleo', THEIRS);
    watch.emit(state('ben', { ben: THEIRS }));
    await settle();
    expect(currentPartyDirectGuest('room1')).toBe(link);
  });

  it('asks the server again later while it has no listener', async () => {
    const watch = setup('ben', 'anna', null);
    await settle();
    expect(watch.setHostJoin).toHaveBeenLastCalledWith(null);
    expect(watch.delays).toEqual([LISTENER_RETRY_MS]);

    watch.found.access = ACCESS;
    watch.retry();
    await settle();
    expect(watch.setHostJoin).toHaveBeenLastCalledWith(formatDirectJoin(MINE));
    expect(watch.delays).toEqual([LISTENER_RETRY_MS]);
  });

  it('drops the direct connection when the new host has no listener', async () => {
    const watch = setup('cleo', 'anna', null);
    startPartyDirectGuest('room1', 'cleo', MINE);
    watch.emit(state('ben'));
    await settle();
    expect(currentPartyDirectGuest('room1')).toBeNull();
    expect(recallPartyDirectJoin('room1')).toBeNull();
  });

  it('does nothing on the first state, for the same host and for another room', async () => {
    const fresh = setup('cleo', null, null);
    fresh.emit(state('anna', { anna: THEIRS }));
    await settle();
    expect(currentPartyDirectGuest('room1')).toBeNull();
    fresh.emit(state('anna', { anna: THEIRS }));
    fresh.emit({ ...state('ben', { ben: THEIRS }), roomId: 'other' });
    await settle();
    expect(currentPartyDirectGuest('room1')).toBeNull();
  });

  describe('a handover missed while offline or reloading', () => {
    it('reconnects to the listener the host announces on the first state', async () => {
      const watch = setup('cleo', null, null);
      const old = startPartyDirectGuest('room1', 'cleo', MINE);
      watch.emit(state('ben', { ben: THEIRS }));
      await settle();
      expect(recallPartyDirectJoin('room1')).toEqual(THEIRS);
      expect(currentPartyDirectGuest('room1')).not.toBe(old);
    });

    it('waits for the announcement of a host that has none yet', async () => {
      const watch = setup('cleo', null, null);
      const old = startPartyDirectGuest('room1', 'cleo', MINE);
      watch.emit(state('ben'));
      await settle();
      expect(currentPartyDirectGuest('room1')).toBe(old);
      expect(recallPartyDirectJoin('room1')).toEqual(MINE);

      watch.emit(state('ben', { ben: THEIRS }));
      await settle();
      expect(recallPartyDirectJoin('room1')).toEqual(THEIRS);
    });

    it('keeps the connection when the host announces the same listener', async () => {
      const watch = setup('cleo', null, null);
      const link = startPartyDirectGuest('room1', 'cleo', THEIRS);
      watch.emit(state('ben', { ben: THEIRS }));
      await settle();
      expect(currentPartyDirectGuest('room1')).toBe(link);
    });

    it('ignores the cached state replayed while subscribing', async () => {
      startPartyDirectGuest('room1', 'cleo', MINE);
      const stop = watchPartyDirectHandover({
        roomId: 'room1',
        myId: 'cleo',
        hostId: 'ben',
        onState: (listener) => {
          listener(state('ben', { ben: THEIRS }));
          return () => undefined;
        },
        setHostJoin: () => undefined,
        findListener: () => Promise.resolve(null),
        schedule: () => () => undefined,
      });
      await settle();
      expect(recallPartyDirectJoin('room1')).toEqual(MINE);
      stop();
    });

    it('does not connect without remembered join data, also not later', async () => {
      const watch = setup('cleo', null, null);
      watch.emit(state('ben', { ben: THEIRS }));
      await settle();
      expect(currentPartyDirectGuest('room1')).toBeNull();

      const link = startPartyDirectGuest('room1', 'cleo', MINE);
      watch.emit(state('ben', { ben: THEIRS }));
      await settle();
      expect(currentPartyDirectGuest('room1')).toBe(link);
    });
  });

  it('stops reacting after stop()', async () => {
    const watch = setup('cleo', 'anna', null);
    watch.stop();
    watch.emit(state('ben', { ben: THEIRS }));
    await settle();
    expect(currentPartyDirectGuest('room1')).toBeNull();
  });
});
