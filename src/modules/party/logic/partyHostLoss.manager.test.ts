import { afterEach, describe, expect, it, vi } from 'vitest';
import { MqttMailboxService } from '../../sync';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { releaseRoomPeers, retainRoomPeer } from '../../room-game';
import { formatDirectJoin, type DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { currentPartyDirectHost, startPartyDirectGuest } from './partyDirectLinks';
import {
  universalPartyManager,
  type PartyPlayer,
  type PartySyncEnvelope,
} from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const HASH = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const HOST: DirectJoin = { addresses: ['192.168.1.10'], port: 47800, certHash: HASH };
const MINE: DirectJoin = { addresses: ['192.168.1.20'], port: 47800, certHash: HASH };

vi.mock('../../../lib/companion/roomListenerApi', () => ({
  fetchRoomListener: () =>
    Promise.resolve({ join: MINE, controlUrl: 'ws://127.0.0.1:1/host?token=tttttttttttttttttttt' }),
}));

class QuietSocket {
  close(): void {}
  send(): void {}
  addEventListener(): void {}
}

const roomId = 'LOSS01';
const topic = `lgg/party/party_${roomId}`;
const player = (id: string, slot: number): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: id === 'anna',
  score: 0,
  joinedAt: slot,
  slot,
});

afterEach(() => {
  releaseRoomPeers(roomId);
  universalPartyManager.leaveParty(roomId);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('unplanned host loss on a standby host (ADR-0015)', () => {
  it.each([
    { name: 'without a mirror the game is noted as lost', canContinue: false },
    { name: 'with a mirror of the game it goes on', canContinue: true },
  ])('opens its listener, hears a guest and takes the room; $name', async ({ canContinue }) => {
    const setRoomRole = vi.fn();
    const game = { stop: () => {}, setRoomRole, canContinue };
    vi.useFakeTimers();
    vi.stubGlobal('RTCPeerConnection', function RTCPeerConnection() {
      throw new Error('no WebRTC in this test');
    });
    vi.stubGlobal('WebSocket', QuietSocket);
    fakeBroker.reset();
    const other = new MqttMailboxService<PartySyncEnvelope>({ topicPrefix: 'lgg/party' });
    const send = async (message: PartySyncEnvelope) => {
      await other.publish(`party_${roomId}`, message);
      fakeBroker.deliver(topic, fakeBroker.on(topic).at(-1)!.payload);
    };
    const ping = (id: string, slot: number) =>
      send({ type: 'PARTY_PRESENCE', roomId, player: player(id, slot) });

    universalPartyManager.joinParty(roomId, 'Ben');
    const myId = universalPartyManager.getMyPlayerId();
    startPartyDirectGuest(roomId, myId, HOST);
    await vi.advanceTimersByTimeAsync(100);
    await send({
      roomId,
      hostId: 'anna',
      status: 'in_game',
      statusAt: 7,
      standby: { id: myId, epoch: 0, at: 1 },
      activeGame: 'werewolf',
      players: [
        player('anna', 0),
        { ...player(myId, 1), hostJoin: formatDirectJoin(MINE)!, updatedAt: Date.now() },
        player('cleo', 2),
      ],
      updatedAt: Date.now(),
    });
    await ping('anna', 0);
    await ping('cleo', 2);
    await vi.advanceTimersByTimeAsync(0);
    expect(universalPartyManager.getRoomState()?.hostId).toBe('anna');
    retainRoomPeer('game', roomId, () => game);
    expect(setRoomRole).toHaveBeenLastCalledWith(
      expect.objectContaining({ hostId: 'anna', standbyId: myId }),
    );

    // The host device dies: nobody is heard until the guest connects to this listener.
    await vi.advanceTimersByTimeAsync(24_000);
    expect(currentPartyDirectHost(roomId)?.join).toEqual(MINE);
    expect(universalPartyManager.getRoomState()?.hostId).toBe('anna');

    for (let i = 0; i < 10; i++) {
      await ping('cleo', 2);
      await vi.advanceTimersByTimeAsync(3000);
    }
    const state = universalPartyManager.getRoomState()!;
    expect(state.hostId).toBe(myId);
    expect(state.lostHost).toEqual(canContinue ? undefined : { id: 'anna', game: 7 });
    expect(setRoomRole).toHaveBeenLastCalledWith(
      expect.objectContaining({ hostId: myId, standbyId: null }),
    );
    other.disconnect();
  });
});
