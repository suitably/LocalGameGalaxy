/**
 * Party game types and the context a game's party route is built from; a leaf file so the
 * catalogue and the party feature share them without importing each other [ID: LIB-CATALOG-PARTY-TYPES]
 */

/** Dice games played in the room, everyone on their own sheet (`modules/room-game`). */
export type RoomDiceGame = 'knister' | 'kniffel' | 'qwixx';
export type PartyGameType =
  | 'guessart'
  | 'garticphone'
  | 'storyteller'
  | 'melodiq-notes'
  | 'melodiq'
  | 'tabletop'
  | 'imposter'
  | 'werewolf'
  | 'wordle'
  | RoomDiceGame;

/** Wire values of the room dice games; the catalogue test checks they match the dice entries. */
// game-list-ok
export const ROOM_DICE_GAMES: readonly RoomDiceGame[] = ['knister', 'kniffel', 'qwixx'];

/** Dice games that run in the party room with a sheet on every device. */
export const isRoomDiceGame = (id: string | null | undefined): id is RoomDiceGame =>
  ROOM_DICE_GAMES.includes(id as RoomDiceGame);

/** What a game needs to build the URL of its running party room. */
export interface PartyRouteContext {
  roomId: string;
  isHost: boolean;
  seat: number;
  /** Opens table games as `role=spectator` (no seat, read-only). */
  spectator: boolean;
  /** Custom tracker URLs from the lobby link (Melodiq phones). */
  trackers: readonly string[];
  tabletopGameId?: string | null;
}
