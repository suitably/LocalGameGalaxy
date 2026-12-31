import type { TFunction } from 'i18next';

/** `game_gone`: deleted on this device. `turn_over`: played in another tab or on another device. */
export type TurnErrorCode = 'game_gone' | 'turn_over';

/** Why a turn cannot be stored. The message is for logs; screens show `turnErrorText`. */
export class TurnError extends Error {
  readonly code: TurnErrorCode;

  constructor(code: TurnErrorCode, message: string) {
    super(message);
    this.name = 'TurnError';
    this.code = code;
  }
}

/** Everything without a code (storage full or blocked, a defect) counts as `failed`. */
export const turnErrorCode = (error: unknown): TurnErrorCode | 'failed' =>
  error instanceof TurnError ? error.code : 'failed';

/** The sentence for the player, in the app's language; never the error's own message (#2458). */
export const turnErrorText = (t: TFunction, error: unknown): string =>
  t(`guessart.turnError.${turnErrorCode(error)}`);
