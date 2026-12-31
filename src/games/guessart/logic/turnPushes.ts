/** Pushes for the next player that wait until the move is out [ID: GUESSART-TURN-PUSHES] (#2166) */
import { PendingTurnPushes } from '../../../modules/sync';
import { LocalGameEngine } from './engine';
import { guessArtMailbox, guessArtPublisher } from './guessArtMailbox';
import { sendTurnPush, type TurnPushParams } from './turnPush';
import type { GameSnapshot } from './types';

export const guessArtTurnPushes = new PendingTurnPushes<GameSnapshot, Omit<TurnPushParams, 'snap'>>(
  {
    mailbox: guessArtMailbox,
    publisher: guessArtPublisher,
    readStored: (gameId) => LocalGameEngine.getGameSnapshot(gameId),
    moveOf: ({ game, round }) => `${game.roundNumber}:${round?.status ?? game.status}`,
    send: (snap, turn) => sendTurnPush({ snap, ...turn }),
  },
);
