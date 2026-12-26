/**
 * Who hears about a Storyteller turn [ID: STORYTELLER-TURN-NOTIFY]
 *
 * Applies the shared rule (`lib/notifications/turnDelivery.ts`) to a story: after a turn on
 * this device (push the next writer's device or notify here) and when a turn arrives from
 * another device (notify here if the next writer plays on this device).
 */
import {
  buildTurnNotificationMessage,
  deliveryAfterOwnMove,
  deliveryForIncomingMove,
  type TurnDeliveryInput,
} from '../../../lib/notifications';
import { PendingTurnPushes } from '../../../modules/sync';
import { LocalStoryEngine } from './engine';
import {
  storyPublisher,
  storytellerMailboxService,
  type StorytellerSyncMessage,
} from './mailboxService';
import { playerAssignment } from './playerAssignment';
import { storytellerNotificationService } from './notificationService';
import type { StoryEntry, StoryGameRecord, StoryGameSnapshot } from '../types';
import { storytellerNotificationCopy } from './notificationCopy';

function turnOf(game: StoryGameRecord, entries: StoryEntry[]) {
  const next = game.players[game.currentPlayerIndex];
  const last = entries[entries.length - 1];
  const input: TurnDeliveryInput | null = next
    ? {
        targetIsLocal: playerAssignment.isLocal(game, next.id),
        allPlayersLocal: game.players.every((p) => playerAssignment.isLocal(game, p.id)),
        targetIsActor: last?.authorId === next.id,
        temporaryClaim: false,
        appVisible: typeof document === 'undefined' || document.visibilityState === 'visible',
      }
    : null;
  return { next, author: last?.authorName, input };
}

function showHere(game: StoryGameRecord, nextName: string, nextId: string, author?: string) {
  const msg = buildTurnNotificationMessage({
    gameType: 'storyteller',
    copy: storytellerNotificationCopy,
    gameName: game.name,
    gameId: game.id,
    actionType: 'turn',
    actorName: author,
    targetPlayerName: nextName,
    targetPlayerId: nextId,
  });
  return storytellerNotificationService.showLocalNotification(msg.title, msg.body, msg.url);
}

/** Tells the next writer; `false`: a push did not go out and is worth another try. */
async function tellNextWriter({ game, entries }: StoryGameSnapshot): Promise<boolean> {
  const { next, author, input } = turnOf(game, entries);
  if (!next || !input) return true;
  const delivery = deliveryAfterOwnMove(input);
  if (delivery.kind === 'push') {
    const delivered = await storytellerNotificationService.dispatchTurnPush({
      game,
      nextPlayer: next,
      authorName: author,
    });
    return delivered !== 'failed';
  }
  if (delivery.kind === 'local') await showHere(game, next.name, next.id, author);
  return true;
}

/** Pushes for the next writer that wait until the turn is out (#2166). */
export const storyTurnPushes = new PendingTurnPushes<StorytellerSyncMessage, 'turn'>({
  mailbox: storytellerMailboxService,
  publisher: storyPublisher,
  readStored: async (gameId) => ({
    type: 'STORY_SYNC',
    snapshot: await LocalStoryEngine.getGameSnapshot(gameId),
  }),
  moveOf: ({ snapshot: { game } }) => `${game.turnNumber}:${game.status}`,
  send: ({ snapshot }) => tellNextWriter(snapshot),
});

/**
 * After this device stored a turn or finished the story, before that is published: a push to
 * another device follows the state, a notification on this one is shown now.
 */
export async function notifyAfterOwnTurn(snapshot: StoryGameSnapshot): Promise<void> {
  const { game, entries } = snapshot;
  const { input } = turnOf(game, entries);
  const pushed =
    game.status === 'writing' && input !== null && deliveryAfterOwnMove(input).kind === 'push';
  storyTurnPushes.noteMove(game.id, { type: 'STORY_SYNC', snapshot }, pushed ? 'turn' : null);
  if (game.status === 'writing' && !pushed) await tellNextWriter(snapshot);
}

/** When a turn from another device arrived. */
export async function notifyIncomingTurn(
  game: StoryGameRecord,
  entries: StoryEntry[],
): Promise<void> {
  const { next, author, input } = turnOf(game, entries);
  if (!next || !input) return;
  if (deliveryForIncomingMove(input).kind === 'local')
    await showHere(game, next.name, next.id, author);
}
