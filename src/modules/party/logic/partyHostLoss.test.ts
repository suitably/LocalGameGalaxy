import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDirectJoin, type DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import {
  closePartyDirectLinks,
  currentPartyDirectGuest,
  currentPartyDirectHost,
  recallPartyDirectJoin,
  startPartyDirectGuest,
} from './partyDirectLinks';
import {
  createPartyHostLossWatch,
  hostLossSteps,
  LINK_DOWN_MS,
  RELINK_STEP_MS,
} from './partyHostLoss';
import { HOST_TIMEOUT_MS } from './partySession';
import type { PartyRoomState } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const HASH = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const join = (host: number): DirectJoin => ({
  addresses: [`192.168.1.${host}`],
  port: 47800,
  certHash: HASH,
});
const value = (host: number) => formatDirectJoin(join(host)) as string;
const OLD = value(10);
const BEN = value(20);
const CLEO = value(30);
const ACCESS = {
  join: join(20),
  controlUrl: 'ws://127.0.0.1:41234/host?token=tttttttttttttttttttt',
};

class QuietSocket {
  close(): void {}
  send(): void {}
  addEventListener(): void {}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const NOW = 1_000_000;
const SILENT = NOW - HOST_TIMEOUT_MS;

const state = (hostJoins: Record<string, string> = { ben: BEN }): PartyRoomState =>
  ({
    roomId: 'room1',
    hostId: 'anna',
    players: ['anna', 'ben', 'cleo', 'dora'].map((id, slot) => ({
      id,
      slot,
      joinedAt: slot,
      hostJoin: hostJoins[id],
    })),
  }) as unknown as PartyRoomState;

const watchOf = (myId: string) =>
  createPartyHostLossWatch({
    roomId: 'room1',
    myId,
    findListener: () => Promise.resolve(ACCESS),
  });
const guestJoin = () => recallPartyDirectJoin('room1');
/** The tick before: the direct connection is seen down from here on. */
const seeDown = (watch: ReturnType<typeof watchOf>) =>
  watch.tick(state(), SILENT, NOW - LINK_DOWN_MS);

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

describe('hostLossSteps', () => {
  it('lists the standby hosts in seat order and then the lost host, the same for everyone', () => {
    const room = state({ cleo: CLEO, ben: BEN });
    const expected = [
      { kind: 'connect', join: BEN },
      { kind: 'connect', join: CLEO },
      { kind: 'connect', join: OLD },
    ];
    expect(hostLossSteps(room, 'dora', OLD)).toEqual(expected);
    expect(hostLossSteps(room, 'ben', OLD)).toEqual([{ kind: 'host' }, ...expected.slice(1)]);
  });

  it('is empty without a standby host', () => {
    expect(hostLossSteps(state({}), 'ben', OLD)).toEqual([]);
  });
});

describe('createPartyHostLossWatch', () => {
  it('moves a guest to the standby host once the host was silent for the takeover time', () => {
    startPartyDirectGuest('room1', 'cleo', join(10));
    const watch = watchOf('cleo');
    watch.tick(state(), NOW - LINK_DOWN_MS, NOW - LINK_DOWN_MS);
    watch.tick(state(), SILENT + 1, NOW);
    expect(guestJoin()).toEqual(join(10));
    watch.tick(state(), SILENT, NOW);
    expect(guestJoin()).toEqual(join(20));
  });

  it('goes back to the old host after a step without a connection, then round again', () => {
    startPartyDirectGuest('room1', 'cleo', join(10));
    const watch = watchOf('cleo');
    seeDown(watch);
    watch.tick(state(), SILENT, NOW);
    watch.tick(state(), SILENT, NOW + RELINK_STEP_MS - 1);
    expect(guestJoin()).toEqual(join(20));
    watch.tick(state(), SILENT, NOW + RELINK_STEP_MS);
    expect(guestJoin()).toEqual(join(10));
    watch.tick(state(), SILENT, NOW + 2 * RELINK_STEP_MS);
    expect(guestJoin()).toEqual(join(20));
  });

  it('opens the listener on the standby host, and closes it when the old host is back', async () => {
    startPartyDirectGuest('room1', 'ben', join(10));
    const watch = watchOf('ben');
    seeDown(watch);
    watch.tick(state(), SILENT, NOW);
    await settle();
    expect(currentPartyDirectGuest('room1')).toBeNull();
    expect(currentPartyDirectHost('room1')?.join).toEqual(ACCESS.join);

    watch.tick(state(), NOW + 1000, NOW + 1000);
    expect(currentPartyDirectHost('room1')).toBeNull();
    expect(guestJoin()).toEqual(join(10));
  });

  it('leaves the connections to the handover once another host is named', async () => {
    startPartyDirectGuest('room1', 'ben', join(10));
    const watch = watchOf('ben');
    seeDown(watch);
    watch.tick(state(), SILENT, NOW);
    await settle();
    watch.tick({ ...state(), hostId: 'ben' }, null, NOW + RELINK_STEP_MS);
    expect(currentPartyDirectHost('room1')).not.toBeNull();
    expect(currentPartyDirectGuest('room1')).toBeNull();
  });

  it('gives a link that was just seen down the time to reconnect', () => {
    const link = startPartyDirectGuest('room1', 'cleo', join(10));
    watchOf('cleo').tick(state(), SILENT, NOW);
    expect(currentPartyDirectGuest('room1')).toBe(link);
  });

  it('does nothing without a standby host or without a direct connection', () => {
    const watch = watchOf('cleo');
    watch.tick(state(), SILENT, NOW);
    expect(currentPartyDirectGuest('room1')).toBeNull();
    const link = startPartyDirectGuest('room1', 'cleo', join(10));
    watch.tick(state({}), SILENT, NOW);
    expect(currentPartyDirectGuest('room1')).toBe(link);
  });
});
