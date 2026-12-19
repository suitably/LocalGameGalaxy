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
  | RoomDiceGame;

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
