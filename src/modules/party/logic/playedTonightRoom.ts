/**
 * The one followed "played tonight" room of this device [ID: MOD-PARTY-PLAYED-ROOM]
 *
 * It stays followed after the screen that opened it is gone, so additions from other hosts keep
 * arriving while a game runs. Following another room ends the previous one.
 */
import { hasPairedServer } from './playedTonightAcquire';
import type { PlayedItem } from './playedTonight';
import { createPlayedRoom, type PlayedRoom } from './playedTonightStore';
import { universalPartyManager } from './universalPartyManager';

let followed: { roomId: string; room: PlayedRoom } | null = null;

export function followPlayedRoom(roomId: string): PlayedRoom {
  if (followed?.roomId === roomId) return followed.room;
  followed?.room.close();
  const room = createPlayedRoom(roomId, {
    answers: () => universalPartyManager.isHost(roomId) || hasPairedServer(),
  });
  followed = { roomId, room };
  return room;
}

const NOTHING: PlayedItem[] = [];

/** The list of `roomId` while it is followed; reading it never starts or ends following. */
export const followedItems = (roomId: string): PlayedItem[] =>
  followed?.roomId === roomId ? followed.room.items() : NOTHING;
