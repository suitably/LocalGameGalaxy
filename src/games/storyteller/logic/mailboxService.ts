/**
 * Storyteller Mailbox Service [ID: STORYTELLER-MAILBOX]
 *
 * Dedicated MQTT synchronization for Storyteller using the shared MqttMailboxService.
 * Completely decoupled from GuessArt.
 */

import { unsentNames } from '../../../modules/player-management';
import { LastStatePublisher, MqttMailboxService } from '../../../modules/sync';
import { LocalStoryEngine } from './engine';
import { getStoryGame } from './repository';
import type { StoryGameSnapshot } from '../types';

export interface StorytellerSyncMessage {
  type: 'STORY_SYNC' | 'STORY_FINISH';
  snapshot: StoryGameSnapshot;
}

export const storytellerMailboxService = new MqttMailboxService<StorytellerSyncMessage>({
  topicPrefix: 'lgg/storyteller/v1',
  clientPrefix: 'lgg_story',
  // Channel = game id, key per game (`roomKeys.ts`); a short link loads the last snapshot.
  retain: () => true,
});

/** For everything but a turn: seats, names, answers to an old state. Never overwrites a newer story. */
export const storyPublisher = new LastStatePublisher<StorytellerSyncMessage>({
  mailbox: storytellerMailboxService,
  readStored: async (gameId) => {
    const snapshot = await LocalStoryEngine.getGameSnapshot(gameId);
    unsentNames.clear(gameId);
    return { type: 'STORY_SYNC', snapshot };
  },
  importReceived: async (gameId, { snapshot }) => {
    if (snapshot?.game?.id !== gameId || !(await getStoryGame(gameId))) return; // deleted here
    await LocalStoryEngine.importSnapshot(snapshot);
  },
});
