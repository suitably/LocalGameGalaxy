/** A reloaded game page pings again without a visit to the party page (#1251). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_PREFIXES, storage } from '../../../lib/storage';
import { ensureRoomKey } from '../../sync/roomKeys';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { universalPartyManager, type PartyPlayer } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const roomId = 'BACK01';

const player = (id: string): PartyPlayer => ({
  id,
  name: 'Ann',
  avatarColor: '#000',
  isHost: true,
  score: 0,
  joinedAt: 1,
  slot: 0,
});

/** What the reload leaves behind: the stored room, and no running heartbeat. */
const storeRoom = (id: string, room = roomId) => {
  ensureRoomKey(room, 'session');
  storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${room}`, {
    roomId: room,
    hostId: id,
    status: 'in_game',
    statusAt: 5,
    activeGame: 'wordle',
    gameId: null,
    players: [player(id)],
    updatedAt: 1,
  });
};

const pings = (room = roomId) => fakeBroker.on(`lgg/party/party_${room}`).length;

afterEach(() => {
  universalPartyManager.leaveParty(roomId);
  vi.useRealTimers();
});

describe('presence after a reload of a game page', () => {
  it('pings again for a player of the stored room', async () => {
    vi.useFakeTimers();
    fakeBroker.reset();
    storeRoom(universalPartyManager.getMyPlayerId());

    universalPartyManager.resumePresence(roomId);
    // The first one waits for the device's key.
    await vi.waitFor(() => expect(pings()).toBeGreaterThan(0));
    const first = pings();
    await vi.advanceTimersByTimeAsync(3000);
    await vi.waitFor(() => expect(pings()).toBeGreaterThan(first));
    expect(universalPartyManager.getRoomState()?.statusAt).toBe(5);
  });

  it('stays quiet on a device that is not in the room', async () => {
    vi.useFakeTimers();
    fakeBroker.reset();
    storeRoom('someone-else', 'BACK02');

    universalPartyManager.resumePresence('BACK02');
    await vi.advanceTimersByTimeAsync(3100);
    expect(pings('BACK02')).toBe(0);
  });
});
