import { playerAssignment } from './playerAssignment';
import { getTurnPlayers } from './turnUtils';
import {
  buildTurnNotificationMessage,
  deliveryForIncomingMove,
  localNotificationPresenter,
  type TurnDelivery,
} from '../../../lib/notifications';
import type { GuessArtGameRecord, GuessArtRound } from './types';
import { guessartNotificationCopy } from './notificationCopy';

export interface ShouldNotifyParams {
  game: GuessArtGameRecord;
  round: GuessArtRound | null;
  isRemoteEvent: boolean;
  isInitialGameStart?: boolean;
  activeGameScreenId?: string | null;
  isDocumentVisible?: boolean;
}

export interface TurnNotificationDecision {
  shouldNotify: boolean;
  reason: string;
  activePlayerName?: string;
  activePlayerId?: string;
  actorName?: string;
  actionType?: 'draw' | 'guess';
}

/** Reasons kept stable for logs and tests. */
const NONE_REASONS: Record<Extract<TurnDelivery, { kind: 'none' }>['reason'], string> = {
  same_player: 'drawing_drawn_by_same_player',
  temporary_claim: 'turn_claimed_temporarily',
  pass_and_play: 'all_players_local_pass_and_play',
  visible: 'already_visible_in_foreground',
  not_on_this_device: 'turn_not_for_local_player',
};

class GuessArtNotificationService {
  private notifiedTurnKeys: Set<string> = new Set();
  private locallyDrawnRoundIds: Set<string> = new Set();
  private activeGameScreenId: string | null = null;

  public setActiveScreenGameId(gameId: string | null): void {
    this.activeGameScreenId = gameId;
  }

  public getActiveScreenGameId(): string | null {
    return this.activeGameScreenId;
  }

  public markRoundDrawnLocally(roundId?: string | null): void {
    if (roundId) {
      this.locallyDrawnRoundIds.add(roundId);
      if (this.locallyDrawnRoundIds.size > 100) {
        const first = this.locallyDrawnRoundIds.values().next().value;
        if (first) this.locallyDrawnRoundIds.delete(first);
      }
    }
  }

  public wasRoundDrawnLocally(roundId?: string | null): boolean {
    if (!roundId) return false;
    return this.locallyDrawnRoundIds.has(roundId);
  }

  public clearHistory(): void {
    this.notifiedTurnKeys.clear();
    this.locallyDrawnRoundIds.clear();
  }

  public isPermissionGranted(): boolean {
    return localNotificationPresenter.hasPermission();
  }

  public async requestPermission(): Promise<boolean> {
    const res = await localNotificationPresenter.requestPermission();
    return res === 'granted';
  }

  /**
   * Pure evaluation function to decide if an OS/browser notification should be dispatched.
   */
  public evaluateTurnNotification(params: ShouldNotifyParams): TurnNotificationDecision {
    const {
      game,
      round,
      isRemoteEvent,
      isInitialGameStart = false,
      activeGameScreenId = null,
      isDocumentVisible = typeof document !== 'undefined'
        ? document.visibilityState === 'visible'
        : true,
    } = params;

    if (!game || !round) {
      return { shouldNotify: false, reason: 'missing_game_or_round' };
    }

    if (isInitialGameStart) {
      return { shouldNotify: false, reason: 'initial_game_start' };
    }

    // Never notify if the action was locally triggered on this device
    if (!isRemoteEvent) {
      return { shouldNotify: false, reason: 'local_action_handoff' };
    }

    if (game.status === 'completed' || round.status === 'completed') {
      return { shouldNotify: false, reason: 'game_completed' };
    }

    // In round 1, the drawer (Host) is already on the screen setting up the game.
    // Never send a drawer turn notification for round 1.
    const isSelecting = game.status === 'selecting' || round.status === 'selecting';
    const isGuessing = game.status === 'guessing' || round.status === 'guessing';

    if (round.roundNumber === 1 && isSelecting) {
      return { shouldNotify: false, reason: 'round_1_drawer_setup' };
    }

    // Determine active drawer and guesser
    const { drawer: activeDrawerObj, guesser: activeGuesserObj } = getTurnPlayers(game, round);

    const activePlayer = isSelecting ? activeDrawerObj : isGuessing ? activeGuesserObj : null;
    const actionType: 'draw' | 'guess' | undefined = isSelecting
      ? 'draw'
      : isGuessing
        ? 'guess'
        : undefined;

    if (!activePlayer || !actionType) {
      return { shouldNotify: false, reason: 'no_active_player' };
    }

    // For guessing, require that the round is actively in guessing status
    if (actionType === 'guess' && round.status !== 'guessing') {
      return { shouldNotify: false, reason: 'drawing_not_submitted_yet' };
    }

    // Never notify a player to guess their own drawing!
    if (actionType === 'guess' && round.drawnById && activePlayer.id === round.drawnById) {
      return { shouldNotify: false, reason: 'drawing_drawn_by_same_player' };
    }

    const delivery = deliveryForIncomingMove({
      targetIsLocal: playerAssignment.isLocal(game, activePlayer.id),
      allPlayersLocal:
        game.players.length > 0 && game.players.every((p) => playerAssignment.isLocal(game, p.id)),
      targetIsActor: false,
      // A turn played with "play here" for a remote player is not announced to anyone.
      temporaryClaim:
        Boolean(round.temporaryClaim) ||
        playerAssignment.isTurnClaimedTemporarily(game.id, activePlayer.id),
      appVisible: activeGameScreenId === game.id && isDocumentVisible,
    });
    if (delivery.kind === 'none') {
      return { shouldNotify: false, reason: NONE_REASONS[delivery.reason] };
    }

    const actorName =
      actionType === 'guess'
        ? round.drawnById
          ? game.players.find((p) => p.id === round.drawnById)?.name
          : activeDrawerObj?.name
        : round.guesserId
          ? game.players.find((p) => p.id === round.guesserId)?.name
          : undefined;

    return {
      shouldNotify: true,
      reason: 'remote_turn_received',
      activePlayerName: activePlayer.name,
      activePlayerId: activePlayer.id,
      actorName,
      actionType,
    };
  }

  /**
   * Dispatches a notification if evaluation passes.
   */
  public async notifyTurnIfEligible(params: ShouldNotifyParams): Promise<boolean> {
    if (!this.isPermissionGranted()) {
      return false;
    }

    const decision = this.evaluateTurnNotification(params);
    if (!decision.shouldNotify || !decision.actionType) {
      return false;
    }

    const gameId = params.game.id;
    const roundId = params.round?.id || `${params.game.roundNumber}`;
    const status = params.round?.status || params.game.status;
    const notificationKey = `${gameId}_${roundId}_${status}_${decision.actionType}`;

    // Prevent duplicate notification for the exact same turn transition
    if (this.notifiedTurnKeys.has(notificationKey)) {
      return false;
    }

    this.notifiedTurnKeys.add(notificationKey);
    if (this.notifiedTurnKeys.size > 100) {
      // Keep set bounded
      const first = this.notifiedTurnKeys.values().next().value;
      if (first) this.notifiedTurnKeys.delete(first);
    }

    const message = buildTurnNotificationMessage({
      gameType: 'guessart',
      copy: guessartNotificationCopy,
      gameName: params.game.name,
      gameId,
      actionType: decision.actionType,
      actorName: decision.actorName,
      targetPlayerName: decision.activePlayerName,
      targetPlayerId: decision.activePlayerId,
    });

    return localNotificationPresenter.showNotification({
      title: message.title,
      body: message.body,
      tag: message.tag,
      icon: message.icon,
      url: message.url,
      data: { url: message.url },
    });
  }

  /**
   * Notifies after a remote snapshot was imported. Skips historical snapshots (older than 30 s)
   * and flags the initial game start so it is not announced as a regular turn.
   */
  public async notifyAfterRemoteImport(
    importResult: { game: GuessArtGameRecord; round: GuessArtRound | null },
    timestamp: number | undefined,
    activeGameScreenId: string | null,
  ): Promise<boolean> {
    const isHistorical = timestamp ? Date.now() - timestamp > 30000 : false;
    if (isHistorical) return false;
    const { game, round } = importResult;
    const isInitialGameStart =
      !round ||
      (round.roundNumber === 1 &&
        (round.status === 'selecting' || (round.status === 'drawing' && !round.word)));

    return this.notifyTurnIfEligible({
      game,
      round,
      isRemoteEvent: true,
      isInitialGameStart,
      activeGameScreenId,
      isDocumentVisible:
        typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
    });
  }
}

export const guessArtNotificationService = new GuessArtNotificationService();
