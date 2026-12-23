import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStorageSafe, storage, STORAGE_KEYS, STORAGE_PREFIXES } from '../../../lib/storage';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { getRoomKey } from '../../sync/roomKeys';
import { begin, deviceIn, end, lobbyOf, now } from '../testing/managerRoom';
import { hostedRoomOf, openRoomForGame } from './openRoom';
import { canInviteToRoom } from './partyRoom';
import { universalPartyManager as manager } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

let room = '';
beforeEach(() => {
  room = begin(fakeBroker);
  storage.set(STORAGE_KEYS.HOST_ROOM_CODE, room);
});
afterEach(() => end(room));

describe('openRoomForGame (#1268)', () => {
  it('opens the own room with the game running, so that lobby guests follow into it', () => {
    expect(hostedRoomOf('melodiq')).toBeNull();
    expect(openRoomForGame('melodiq')).toBe(room);
    expect(now()).toMatchObject({ status: 'in_game', activeGame: 'melodiq' });
    expect(canInviteToRoom(room)).toBe(true);
    expect(hostedRoomOf('melodiq')).toBe(room);
  });

  it('asked again it changes nothing: guests are not sent into the game a second time', () => {
    openRoomForGame('melodiq');
    const [{ statusAt }, key] = [now(), getRoomKey(room)];
    vi.advanceTimersByTime(5000);
    openRoomForGame('melodiq', room);
    expect(now().statusAt).toBe(statusAt);
    expect(getRoomKey(room)).toBe(key);
  });

  it('gives a room whose key went with the last session a new one (#1267)', () => {
    openRoomForGame('melodiq');
    sessionStorageSafe.remove(`${STORAGE_PREFIXES.ROOM_KEY}${room}`);
    expect(canInviteToRoom(room)).toBe(false);
    openRoomForGame('melodiq', room);
    expect(canInviteToRoom(room)).toBe(true);
  });

  it('takes the game over in the room this device hosts already', () => {
    manager.createParty('Me', room);
    manager.launchGame(room, 'knister');
    expect(openRoomForGame('melodiq')).toBe(room);
    expect(now().activeGame).toBe('melodiq');
  });

  it('leaves the own room alone while another device hosts it', async () => {
    manager.joinParty(room, 'Me');
    const other = await deviceIn(room, 'other');
    const state = lobbyOf(room, 'other', 7, ['other', manager.getMyPlayerId()]);
    await other.state(state);
    await other.pingAsHost(state);
    expect(now().hostId).toBe('other');
    expect(openRoomForGame('melodiq')).toBe(room);
    expect(now()).toMatchObject({ hostId: 'other', status: 'lobby', activeGame: null });
  });
});
