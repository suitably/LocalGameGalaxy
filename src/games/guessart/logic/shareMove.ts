/** Tells the other devices about a stored move [ID: GUESSART-SHARE-MOVE] */
import { guessArtMailbox } from './guessArtMailbox';
import { sendTurnPush, turnDelivery, type TurnPushParams } from './turnPush';
import { guessArtTurnPushes } from './turnPushes';
import type { GameSnapshot } from './types';

/**
 * Publishes the state, then tells the next player. It ends by itself in the background, errors are
 * logged: the move is stored already, and without a broker the mailbox takes 10 s to answer (#2135).
 * A push to another device is noted first and follows the state whenever that goes out (#2166).
 */
export function shareMove(snap: GameSnapshot, turn?: Omit<TurnPushParams, 'snap'>): void {
  const pushed = turn !== undefined && turnDelivery({ snap, ...turn }).kind === 'push';
  guessArtTurnPushes.noteMove(snap.game.id, snap, pushed ? turn : null);
  const share = async () => {
    try {
      await guessArtMailbox.publish(snap.game.id, snap);
    } catch (err) {
      console.warn('[GuessArt] Failed to publish a move:', err);
    }
    if (turn && !pushed) await sendTurnPush({ snap, ...turn });
  };
  share().catch((err) => console.warn('[GuessArt] Failed to tell the next player:', err));
}
