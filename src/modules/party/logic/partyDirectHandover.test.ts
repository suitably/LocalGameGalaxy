import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { formatDirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { watchPartyDirectHandover } from './partyDirectHandover';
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
    findListener: () => Promise.resolve(access),
  });
  return { stop, setHostJoin, emit: (next: PartyRoomState) => listener?.(next) };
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

  it('stops reacting after stop()', async () => {
    const watch = setup('cleo', 'anna', null);
    watch.stop();
    watch.emit(state('ben', { ben: THEIRS }));
    await settle();
    expect(currentPartyDirectGuest('room1')).toBeNull();
  });
});
