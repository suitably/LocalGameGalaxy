import { unsentNames } from '../../../modules/player-management';
import { LastStatePublisher, MqttMailboxService } from '../../../modules/sync';
import { LocalGameEngine } from './engine';
import { getLocalGame } from './repository';
import type { GameSnapshot } from './types';

export const guessArtMailbox = new MqttMailboxService<GameSnapshot>({
  topicPrefix: 'lgg/ga',
  // Channel = game id, key per game (`roomKeys.ts`); a short link loads the last snapshot.
  retain: () => true,
});

/** For everything that is no move: seats, names, sharing, answers. Never overwrites a newer game. */
export const guessArtPublisher = new LastStatePublisher<GameSnapshot>({
  mailbox: guessArtMailbox,
  readStored: async (gameId) => {
    const snapshot = await LocalGameEngine.getGameSnapshot(gameId);
    unsentNames.clear(gameId);
    return snapshot;
  },
  importReceived: async (gameId, snapshot) => {
    if (snapshot.game?.id !== gameId || !(await getLocalGame(gameId))) return; // deleted here
    await LocalGameEngine.importSnapshot(snapshot);
  },
});
