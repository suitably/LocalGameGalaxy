import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { formatDirectJoin, type DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { MqttMailboxService } from '../../sync';
import { ensureRoomKey, getRoomKey } from '../../sync/roomKeys';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import {
  closePartyDirectLinks,
  recallPartyDirectJoin,
  startPartyDirectGuest,
} from './partyDirectLinks';
import { universalPartyManager, type PartySyncEnvelope } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const HASH = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const join = (address: string): DirectJoin => ({
  addresses: [address],
  port: 47800,
  certHash: HASH,
});
const CACHED = join('192.168.1.20');
const LINKED = join('192.168.1.30');
const LIVE = join('192.168.1.40');

/** A returning guest: the stored room state has a host that announced `CACHED`. */
async function returnToRoom(roomId: string, remembered: DirectJoin) {
  const player = (id: string, hostJoin?: DirectJoin) => ({
    id,
    name: id,
    avatarColor: '#000',
    isHost: id === 'anna',
    score: 0,
    joinedAt: 1,
    hostJoin: hostJoin ? (formatDirectJoin(hostJoin) ?? undefined) : undefined,
  });
  storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, {
    roomId,
    hostId: 'anna',
    status: 'lobby',
    activeGame: null,
    players: [player('anna', CACHED)],
    updatedAt: 1,
  });
  ensureRoomKey(roomId, 'session'); // From the invite link.
  // What the lobby card does with the join data of the link, before the party is joined.
  startPartyDirectGuest(roomId, universalPartyManager.getMyPlayerId(), remembered);
  universalPartyManager.joinParty(roomId, 'Ben');

  const anna = new MqttMailboxService<PartySyncEnvelope>({
    topicPrefix: 'lgg/party',
    keyFor: () => getRoomKey(roomId),
  });
  const ping = async (hostJoin: DirectJoin) => {
    const topic = `lgg/party/party_${roomId}`;
    await anna.publish(`party_${roomId}`, {
      type: 'PARTY_PRESENCE',
      roomId,
      player: player('anna', hostJoin),
    });
    fakeBroker.deliver(topic, fakeBroker.on(topic).at(-1)!.payload);
  };
  const leave = () => {
    universalPartyManager.leaveParty(roomId);
    anna.disconnect();
  };
  return { ping, leave };
}

beforeEach(() => {
  fakeBroker.reset();
  vi.stubGlobal('RTCPeerConnection', function RTCPeerConnection() {
    throw new Error('no WebRTC in this test');
  });
});

afterEach(() => {
  closePartyDirectLinks();
  vi.unstubAllGlobals();
});

describe('universalPartyManager missed handover (#1137)', () => {
  it('keeps fresh invite join data over the cached room state', async () => {
    const room = await returnToRoom('MISSED1', LINKED);
    expect(recallPartyDirectJoin('MISSED1')).toEqual(LINKED);
    room.leave();
  });

  it('checks the live ping even when the cached state matches the remembered join', async () => {
    const room = await returnToRoom('MISSED2', CACHED);
    await room.ping(LIVE);
    await vi.waitFor(() => expect(recallPartyDirectJoin('MISSED2')).toEqual(LIVE));
    room.leave();
  });
});
