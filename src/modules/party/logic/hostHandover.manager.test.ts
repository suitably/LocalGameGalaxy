import { describe, expect, it, vi } from 'vitest';
import { MqttMailboxService } from '../../sync';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { getRoomKey } from '../../sync/roomKeys';
import { releaseRoomPeers, retainRoomPeer, type RoomRole } from '../../room-game';
import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { partyStandby } from './partyStandby';
import {
  universalPartyManager,
  type PartyRoomState,
  type PartySyncEnvelope,
} from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const WD = '192.168.1.20:47800:AbC-_0123456789';

/** This device hosts `roomId`; Ben and Cleo run the host app too. */
async function roomWithTwoStandbys(roomId: string) {
  const topic = `lgg/party/party_${roomId}`;
  fakeBroker.reset();
  universalPartyManager.createParty('Hostina', roomId);
  const roles: RoomRole[] = [];
  const stop = vi.fn();
  retainRoomPeer('game', roomId, () => ({ stop, setRoomRole: (r) => void roles.push(r) }));
  const other = new MqttMailboxService<PartySyncEnvelope>({
    topicPrefix: 'lgg/party',
    keyFor: () => getRoomKey(roomId),
  });
  const key = (c: string) => `${c.repeat(43)}.${c.repeat(43)}`;
  const ping = async (id: string, sealKey: string) => {
    const player = { id, name: id, avatarColor: '#000', isHost: false, score: 0 };
    const before = fakeBroker.on(topic).length;
    await other.publish(`party_${roomId}`, {
      type: 'PARTY_PRESENCE',
      roomId,
      player: { ...player, joinedAt: Date.now() + 1, hostJoin: WD },
      sealKey,
    });
    // Repeated: this device may still be subscribing, and publishes on the same topic itself.
    await vi.waitFor(() => {
      fakeBroker
        .on(topic)
        .slice(before)
        .forEach((m) => fakeBroker.deliver(topic, m.payload));
      const state = universalPartyManager.getRoomState();
      expect(state?.players.some((p) => p.id === id)).toBe(true);
    });
  };
  await ping('ben', key('b'));
  await ping('cleo', key('c'));
  return { roles, stop, ping, key, done: () => other.disconnect() };
}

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

  it('mirrors to the one device the host chose, and to the new host before a handover', async () => {
    const roomId = 'STANDBY1';
    const { roles, key, done } = await roomWithTwoStandbys(roomId);
    expect(roles.at(-1)).toMatchObject({ standbyId: null, mirrorTo: null });

    expect(universalPartyManager.chooseStandby(roomId, 'ben')).toBe(true);
    expect(roles.at(-1)).toMatchObject({
      standbyId: 'ben',
      mirrorTo: { id: 'ben', key: key('b') },
    });
    // A handover in a game: Ben gets the game first, and the room once the game is out.
    universalPartyManager.chooseStandby(roomId, null);
    universalPartyManager.launchGame(roomId, 'werewolf');
    let sent = () => {};
    const idle = () => new Promise<void>((resolve) => (sent = resolve));
    const sealed = { stop: () => {}, setRoomRole: vi.fn(), idle };
    retainRoomPeer('sealed', roomId, () => sealed);
    expect(universalPartyManager.handOverHost(roomId, 'ben')).toBe(true);
    expect(sealed.setRoomRole.mock.lastCall?.[0]).toMatchObject({ mirrorTo: { id: 'ben' } });
    expect(universalPartyManager.isHost(roomId)).toBe(true);
    sent();
    await vi.waitFor(() => expect(universalPartyManager.isHost(roomId)).toBe(false));
    expect(sealed.setRoomRole.mock.lastCall?.[0]).toMatchObject({
      hostId: 'ben',
      mirrorTo: { id: 'ben' },
    });
    universalPartyManager.leaveParty(roomId);
    done();
  });

  it('a removed standby host is none any more, and leaving stops the kept games', async () => {
    const roomId = 'STANDBY2';
    const { roles, stop, ping, key, done } = await roomWithTwoStandbys(roomId);
    universalPartyManager.chooseStandby(roomId, 'cleo');
    expect(roles.at(-1)?.mirrorTo?.id).toBe('cleo');
    universalPartyManager.removeFromParty(roomId, 'cleo');
    expect(roles.at(-1)).toMatchObject({ standbyId: null, mirrorTo: null });
    await ping('cleo', key('c'));
    expect(roles.at(-1)?.mirrorTo).toBeNull();

    expect(stop).not.toHaveBeenCalled();
    universalPartyManager.leaveParty(roomId);
    expect(stop).toHaveBeenCalled();
    expect(universalPartyManager.chooseStandby(roomId, 'ben')).toBe(false);
    releaseRoomPeers(roomId);
    done();
  });

  it('stops the mirror and says why when a second device claims to be the standby', async () => {
    const roomId = 'STANDBY3';
    const { roles, ping, key, done } = await roomWithTwoStandbys(roomId);
    universalPartyManager.chooseStandby(roomId, 'ben');
    expect(universalPartyManager.standbyStatus(roomId, 'ben')).toBe('ready');
    const told = vi.fn();
    const stop = universalPartyManager.onPartyUpdate(told);
    told.mockClear();
    await ping('ben', key('x'));
    await vi.waitFor(() => expect(roles.at(-1)?.mirrorTo).toBeNull());
    expect(told).toHaveBeenCalled();
    expect(universalPartyManager.standbyStatus(roomId, 'ben')).toBe('disputed');
    stop();
    universalPartyManager.leaveParty(roomId);
    done();
  });

  it.each([
    { name: 'fails', idle: () => Promise.reject(new Error('no key')), waitMs: 0 },
    { name: 'hangs', idle: () => new Promise<void>(() => {}), waitMs: 1000 },
  ])('hands the room over when sending the game $name', async ({ name, idle, waitMs }) => {
    const roomId = `HANDOVER-${name.toUpperCase()}`;
    const { done } = await roomWithTwoStandbys(roomId);
    universalPartyManager.launchGame(roomId, 'werewolf');
    retainRoomPeer('sealed', roomId, () => ({ stop: () => {}, idle }));
    vi.useFakeTimers();
    try {
      expect(universalPartyManager.handOverHost(roomId, 'ben')).toBe(true);
      if (waitMs > 0) {
        await vi.advanceTimersByTimeAsync(waitMs - 1);
        expect(universalPartyManager.isHost(roomId)).toBe(true);
      }
      await vi.advanceTimersByTimeAsync(1);
      expect(universalPartyManager.isHost(roomId)).toBe(false);
      expect(universalPartyManager.getRoomState()?.hostId).toBe('ben');
    } finally {
      vi.useRealTimers();
    }
    universalPartyManager.leaveParty(roomId);
    done();
  });

  it('says that no backup works when two keys claim the host, or it cannot seal', async () => {
    const roomId = 'STANDBY4';
    const { ping, key, done } = await roomWithTwoStandbys(roomId);
    const status = () => universalPartyManager.standbyStatus(roomId, 'ben');
    expect(status()).toBe('ready');
    vi.stubGlobal('crypto', {});
    expect(status()).toBe('hostNoKey');
    vi.unstubAllGlobals();

    const told = vi.fn();
    const stop = universalPartyManager.onPartyUpdate(told);
    told.mockClear();
    await ping(universalPartyManager.getMyPlayerId(), key('x'));
    await vi.waitFor(() => expect(status()).toBe('hostDisputed'));
    expect(told).toHaveBeenCalled();
    stop();
    universalPartyManager.leaveParty(roomId);
    done();
  });

  it('a new host that reloads while it waits for the game still waits', () => {
    const roomId = 'RELOAD1';
    const me = universalPartyManager.getMyPlayerId();
    const state = (hostId: string, hostEpoch: number): PartyRoomState => ({
      roomId,
      hostId,
      hostEpoch,
      status: 'in_game',
      statusAt: 7,
      activeGame: 'werewolf',
      players: [],
      updatedAt: 1,
    });
    // What a takeover left in storage; the reloaded page has no live state of the room.
    partyStandby.roleFor(state('old', 1), me);
    partyStandby.roleFor(state(me, 2), me);
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, state(me, 2));
    const roles: RoomRole[] = [];
    retainRoomPeer('waiting', roomId, () => ({
      stop: () => {},
      setRoomRole: (r) => void roles.push(r),
    }));

    expect(universalPartyManager.inheritsGame(roomId)).toBe(true);
    universalPartyManager.resumeInheritedGame(roomId);
    expect(roles.at(-1)?.hostId).toBe(me);
    universalPartyManager.gameArrived(roomId);
    expect(universalPartyManager.inheritsGame(roomId)).toBe(false);
    universalPartyManager.leaveParty(roomId);
  });
});
