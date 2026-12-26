/** Tells the other devices about a stored move [ID: GUESSART-SHARE-MOVE] */
import { guessArtMailbox } from './guessArtMailbox';
import { sendTurnPush, type TurnPushParams } from './turnPush';
import type { GameSnapshot } from './types';

/**
 * Publishes the state, then tells the next player. It ends by itself in the background, errors are
 * logged: the move is stored already, and without a broker the mailbox takes 10 s to answer (#2135).
 */
export function shareMove(snap: GameSnapshot, turn?: Omit<TurnPushParams, 'snap'>): void {
  const share = async () => {
    try {
      await guessArtMailbox.publish(snap.game.id, snap);
    } catch (err) {
      console.warn('[GuessArt] Failed to publish a move:', err);
    }
    if (turn) await sendTurnPush({ snap, ...turn });
  };
  share().catch((err) => console.warn('[GuessArt] Failed to tell the next player:', err));
}
