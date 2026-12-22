/** A reloaded game page pings again without a visit to the party page (#1251). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_PREFIXES, storage } from '../../../lib/storage';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { universalPartyManager, type PartyPlayer } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const roomId = 'BACK01';
const topic = `lgg/party/party_${roomId}`;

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
const storeRoom = (id: string) =>
  storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, {
    roomId,
    hostId: id,
    status: 'in_game',
    statusAt: 5,
    activeGame: 'wordle',
    gameId: null,
    players: [player(id)],
    updatedAt: 1,
  });

const pings = () => fakeBroker.on(topic).length;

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
    expect(pings()).toBeGreaterThan(first);
    expect(universalPartyManager.getRoomState()?.statusAt).toBe(5);
  });

  it('stays quiet on a device that is not in the room', async () => {
    vi.useFakeTimers();
    fakeBroker.reset();
    storeRoom('someone-else');

    universalPartyManager.resumePresence(roomId);
    await vi.advanceTimersByTimeAsync(3100);
    expect(pings()).toBe(0);
  });
});
