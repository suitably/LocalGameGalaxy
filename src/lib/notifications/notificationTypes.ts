/**
 * notificationTypes.ts - Types for unified notification formatting and presentation
 */

export type TurnActionType = 'draw' | 'guess' | 'turn' | 'game_start';

/** Copy a game supplies for its own notifications; the builder falls back to generic texts. */
export interface NotificationCopy {
  /** Display name when the caller passes no `gameName`. */
  gameName?: () => string;
  /** Body of a `turn` notification (replaces the generic "your turn" text). */
  turnBody?: (actorName?: string) => string;
}

export interface TurnNotificationParams {
  gameType: 'guessart' | 'storyteller' | string;
  gameName?: string;
  /** Game-specific texts; see `NotificationCopy`. */
  copy?: NotificationCopy;
  gameId: string;
  actionType: TurnActionType;
  actorName?: string;
  targetPlayerName?: string;
  targetPlayerId?: string;
  relayUrl?: string;
  origin?: string;
}

export interface NotificationMessagePayload {
  title: string;
  body: string;
  tag: string;
  icon: string;
  url: string;
  action: TurnActionType;
}

export interface ShowNotificationOptions {
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  badge?: string;
  url?: string;
  data?: unknown;
}
