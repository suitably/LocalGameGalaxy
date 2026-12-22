import { afterEach, describe, expect, it } from 'vitest';
import { sessionStorageSafe, storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { setRoomKey } from '../../sync/roomKeys';
import { canInviteToRoom, isPartyRoomCode } from './partyRoom';

const ROOM = 'ROOM42';
const stateKey = `${STORAGE_PREFIXES.PARTY_STATE}${ROOM}`;

afterEach(() => {
  storage.remove(stateKey);
  sessionStorageSafe.remove(`${STORAGE_PREFIXES.ROOM_KEY}${ROOM}`);
});

describe('canInviteToRoom', () => {
  it('invites to a lobby room of this session', () => {
    storage.setJson(stateKey, { roomId: ROOM });
    setRoomKey(ROOM, 'k'.repeat(43), 'session');
    expect(canInviteToRoom(ROOM)).toBe(true);
  });

  it('does not invite to a stored room whose key went with the last session', () => {
    storage.setJson(stateKey, { roomId: ROOM });
    expect(isPartyRoomCode(ROOM)).toBe(true);
    expect(canInviteToRoom(ROOM)).toBe(false);
  });

  it('does not invite to a code that is no lobby room', () => {
    expect(canInviteToRoom('OTHER1')).toBe(false);
    expect(canInviteToRoom(null)).toBe(false);
  });
});
