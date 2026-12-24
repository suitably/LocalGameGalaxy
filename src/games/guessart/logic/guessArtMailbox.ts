import { LastStatePublisher, MqttMailboxService } from '../../../modules/sync';
import { LocalGameEngine } from './engine';
import type { GameSnapshot } from './types';

export const guessArtMailbox = new MqttMailboxService<GameSnapshot>({
  topicPrefix: 'lgg/ga',
  // Channel = game id, key per game (`roomKeys.ts`); a short link loads the last snapshot.
  retain: () => true,
});

/** For seats and answers to an old state. Never overwrites a newer game (#1381). */
export const guessArtPublisher = new LastStatePublisher<GameSnapshot>({
  mailbox: guessArtMailbox,
  readStored: (gameId) => LocalGameEngine.getGameSnapshot(gameId),
});
