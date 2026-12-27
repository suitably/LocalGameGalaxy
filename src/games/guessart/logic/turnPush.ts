/**
 * Tells the next player about their turn after a move on this device [ID: GUESSART-TURN-PUSH]
 *
 * The decision (push to the other device, notify here, or nothing) is `deliveryAfterOwnMove`;
 * this file only resolves the players and sends. When: `shareMove.ts`, `turnPushes.ts`.
 */
import { gameRelayStorage } from '../../../lib/push/gameRelayStorage';
import { pushClient } from '../../../lib/push/pushClient';
import {
  buildTurnNotificationMessage,
  deliveryAfterOwnMove,
  localNotificationPresenter,
  type TurnDelivery,
} from '../../../lib/notifications';
import { playerAssignment } from './playerAssignment';
import type { GameSnapshot } from './types';
import { guessartNotificationCopy } from './notificationCopy';

export interface TurnPushParams {
  snap: GameSnapshot;
  /** Player who just moved. */
  actorId?: string;
  targetPlayerId: string;
  actionType: 'draw' | 'guess';
  /** The move was made with "play here" for a remote player. */
  temporaryClaim: boolean;
}

/** How the next player hears about the move, by the seats as they are now. */
export function turnDelivery({
  snap: { game },
  actorId,
  targetPlayerId,
  temporaryClaim,
}: TurnPushParams): TurnDelivery {
  return deliveryAfterOwnMove({
    targetIsLocal: playerAssignment.isLocal(game, targetPlayerId),
    allPlayersLocal: game.players.every((p) => playerAssignment.isLocal(game, p.id)),
    targetIsActor: actorId === targetPlayerId,
    temporaryClaim,
    appVisible: typeof document === 'undefined' || document.visibilityState === 'visible',
  });
}

/** Returns `false` when a push did not go out and is worth another try. */
export async function sendTurnPush(params: TurnPushParams): Promise<boolean> {
  const { snap, actorId, targetPlayerId, actionType } = params;
  const { game } = snap;
  const target = game.players.find((p) => p.id === targetPlayerId);
  if (!target) return true;
  const actor = game.players.find((p) => p.id === actorId);

  const delivery = turnDelivery(params);
  if (delivery.kind === 'none') return true;

  const relayUrl = gameRelayStorage.getEffectiveRelay(game.id, target.relayUrl) || undefined;
  const message = buildTurnNotificationMessage({
    gameType: 'guessart',
    copy: guessartNotificationCopy,
    gameName: game.name,
    gameId: game.id,
    actionType,
    actorName: actor?.name,
    targetPlayerName: target.name,
    targetPlayerId: target.id,
    relayUrl,
  });

  if (delivery.kind === 'local') {
    await localNotificationPresenter
      .showNotification({ ...message, data: { url: message.url } })
      .catch(() => {});
    return true;
  }

  try {
    const delivered = await pushClient.sendGamePushNotification({
      gameId: game.id,
      senderPlayerId: actorId,
      targetPlayerId: target.id,
      targetRelayUrl: relayUrl,
      ntfyTopic: target.ntfyTopic,
      webPush: target.webPush,
      targetMethod: target.notificationMethod,
      title: message.title,
      body: message.body,
      url: message.url,
      tag: message.tag,
      icon: message.icon,
      action: actionType,
    });
    return delivered !== 'failed';
  } catch (e) {
    console.warn('[GuessArt] Failed to send turn push notification:', e);
    return false;
  }
}
