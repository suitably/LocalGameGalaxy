import { describe, expect, it, vi } from 'vitest';
import { MqttMailboxService } from '../../sync';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { getRoomKey } from '../../sync/roomKeys';
import { universalPartyManager, type PartySyncEnvelope } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const WD = '192.168.1.20:47800:AbC-_0123456789';

describe('universalPartyManager host handover (ADR-0015)', () => {
  it('announces a standby host in presence and hands the room over to it', async () => {
    const roomId = 'HANDOVER1';
    const topic = `lgg/party/party_${roomId}`;
    fakeBroker.reset();
    universalPartyManager.createParty('Hostina', roomId);
    expect(universalPartyManager.isHost(roomId)).toBe(true);

    // Another device with the host app joins: its presence ping carries its listener's join data.
    const ben = new MqttMailboxService<PartySyncEnvelope>({
      topicPrefix: 'lgg/party',
      keyFor: () => getRoomKey(roomId),
    });
    const benPlayer = {
      id: 'ben',
      name: 'Ben',
      avatarColor: '#000',
      isHost: false,
      score: 0,
      joinedAt: Date.now(),
      hostJoin: WD,
    };
    await ben.publish(`party_${roomId}`, { type: 'PARTY_PRESENCE', roomId, player: benPlayer });
    fakeBroker.deliver(topic, fakeBroker.on(topic).at(-1)!.payload);
    await vi.waitFor(() =>
      expect(
        universalPartyManager.getRoomState()?.players.find((p) => p.id === 'ben')?.hostJoin,
      ).toBe(WD),
    );

    expect(universalPartyManager.handOverHost(roomId, 'nobody')).toBe(false);
    const epoch = universalPartyManager.getRoomState()?.hostEpoch ?? 0;
    expect(universalPartyManager.handOverHost(roomId, 'ben')).toBe(true);
    const state = universalPartyManager.getRoomState()!;
    expect(state.hostId).toBe('ben');
    expect(state.hostEpoch).toBe(epoch + 1);
    expect(universalPartyManager.isHost(roomId)).toBe(false);
    // Only the host can hand over.
    expect(universalPartyManager.handOverHost(roomId, 'ben')).toBe(false);

    universalPartyManager.setHostJoin('not valid');
    universalPartyManager.setHostJoin(WD);
    universalPartyManager.setHostJoin(null);
    universalPartyManager.leaveParty(roomId);
    ben.disconnect();
  });
});
