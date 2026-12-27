/**
 * Tabletop Multi-Channel Synchronization Hook [ID: HOOK-TABLETOP-SYNC]
 *
 * The host (TV) owns the game state: other devices apply their actions locally for instant
 * feedback, send them as intents, and then take the host's deltas as the truth.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MqttMailboxService, useMultiChannelSync } from '../../../modules/sync';
import { generateUUID } from '../../../lib/uuid';
import { universalPartyManager } from '../../../modules/party';
import { createStarAwareMailbox } from '../../../modules/room-game';
import {
  acceptIntent,
  classifyDelta,
  isSyncedIntent,
  resolveSenderSeat,
  seatKeyMissing,
  senderIsSpectator,
  type JoinedDevice,
  type RosterEntry,
  type TabletopSyncEnvelope,
  type TabletopSyncAction,
  isTabletopSyncEnvelope,
} from '../logic/syncProtocol';
import { diffGame } from '../logic/stateDelta';
import { authorizeSeatIntent } from '../logic/intentAuthorization';
import { HeldDrags } from '../logic/heldDrags';
import { prepareHostAction } from '../logic/hostActions';
import { PrivateHandChannel } from '../logic/privateHandChannel';
import type { TabletopGameDefinition } from '../logic/types';
import type { TabletopAction } from '../logic/tabletopReducer';

interface UseTabletopSyncOptions {
  roomId: string | null;
  isHost: boolean;
  game: TabletopGameDefinition;
  dispatch: React.Dispatch<TabletopAction>;
  onReturnToLobby?: () => void;
  /** Seat of this device (phones); its private hand is sealed for it. */
  seat?: number | null;
  /** This device only watches: it sends no intents and the host would reject them anyway. */
  spectator?: boolean;
  /**
   * Non-host: the local game load has finished. The snapshot is requested only then, so the
   * local `LOAD_GAME` of the starter JSON can never overwrite the host's state (#667).
   */
  ready?: boolean;
  /** Non-host: called once the host's snapshot was applied (e.g. to clear a local load error). */
  onSnapshot?: () => void;
}

/** Non-host: shortest gap between two resync requests. */
const RESYNC_INTERVAL_MS = 1500;

/** The host's party roster for this room, or null outside a party. */
const partyRoster = (roomId: string | null): RosterEntry[] | null => {
  const state = universalPartyManager.getRoomState();
  return state && state.roomId === roomId ? state.players : null;
};

export function useTabletopSync({
  roomId,
  isHost,
  game,
  dispatch,
  onReturnToLobby,
  seat = null,
  spectator = false,
  ready = true,
  onSnapshot,
}: UseTabletopSyncOptions) {
  const onSnapshotRef = useRef(onSnapshot);
  useEffect(() => {
    onSnapshotRef.current = onSnapshot;
  }, [onSnapshot]);
  const [senderId] = useState(() => `tt_${generateUUID().slice(0, 8)}`);
  const gameRef = useRef(game);
  /** Host: devices that announced themselves as spectators. */
  const spectatorsRef = useRef(new Set<string>());
  /** Host: seat and party id each device joined with (`REQUEST_SNAPSHOT`). */
  const joinedRef = useRef(new Map<string, JoinedDevice>());
  /** Host: last broadcast sequence number. Others: last applied one (`null` = no snapshot yet). */
  const seqRef = useRef<number | null>(isHost ? 0 : null);
  /** Others: sender id of the host whose snapshot was applied last. */
  const hostRef = useRef<string | null>(null);
  /** Others: host this seat already sent its key again for, and when it last asked to resync. */
  const keyResentToRef = useRef<string | null>(null);
  const lastResyncRef = useRef(0);
  const lastSentGameRef = useRef(game);
  /** The role can change with the room's host (`useTableHost`). */
  const wasHostRef = useRef(isHost);
  const [hands] = useState(() => new PrivateHandChannel());
  /** Host: running drags of every device. Others: the own one. */
  const [drags] = useState(() => new HeldDrags());
  /** Sealing is async; one queue keeps sends and applies in sequence order. */
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback((task: () => Promise<void>) => {
    queueRef.current = queueRef.current
      .then(task)
      .catch((err) => console.warn('[Tabletop] Sync step failed:', err));
  }, []);

  // Channel = room code, so the party room's key encrypts it (ADR 0009). Nothing is retained: a
  // joining seat asks the host for a snapshot.
  const [brokers] = useState(
    () => new MqttMailboxService<TabletopSyncEnvelope>({ topicPrefix: 'lgg/tabletop' }),
  );
  const mailbox = useMemo(
    // Over the room's QR-signaled star when it has one (ADR-0014), else over the brokers as before.
    () =>
      createStarAwareMailbox<TabletopSyncEnvelope>({
        mailbox: brokers,
        roomOf: (channelId) => channelId,
        isMessage: isTabletopSyncEnvelope,
      }),
    [brokers],
  );
  const broadcastActionRef = useRef<(action: TabletopSyncAction) => void>(() => {});

  /** Host: sends the whole table as it is now. */
  const sendSnapshot = useCallback(async () => {
    // Read together before the await: a change while sealing must not raise only the number.
    const table = gameRef.current;
    const seq = seqRef.current ?? 0;
    const out = await hands.outgoingSnapshot(table);
    broadcastActionRef.current({ type: 'STATE_SNAPSHOT', ...out, seq });
  }, [hands]);

  /** Non-host: asks the host for a snapshot, with the seat key so it can seal this hand. */
  const requestSnapshot = useCallback(async () => {
    const publicKey = seat !== null ? await hands.publicKey() : undefined;
    broadcastActionRef.current({
      type: 'REQUEST_SNAPSHOT',
      ...(seat !== null ? { seat } : {}),
      ...(publicKey ? { publicKey } : {}),
      ...(spectator ? { spectator: true } : {}),
      playerId: universalPartyManager.getMyPlayerId(),
    });
  }, [hands, seat, spectator]);

  /**
   * Non-host: a resync request, at most one per interval while deltas keep arriving. Not before
   * the own game load finished: the `ready` request follows then (#667).
   */
  const resync = useCallback(async () => {
    const now = Date.now();
    if (!ready || now - lastResyncRef.current < RESYNC_INTERVAL_MS) return;
    lastResyncRef.current = now;
    await requestSnapshot();
  }, [requestSnapshot, ready]);

  const handleIncomingMessage = useCallback(
    (envelope: TabletopSyncEnvelope) => {
      if (envelope.senderId === senderId) return; // Ignore own echo
      const action = envelope.action;

      /** Host: the sender as the host knows it; the seat it joined with wins over a claim. */
      const sender = (claim: { spectator?: boolean; playerId?: string; seat?: number }) => {
        const joined = joinedRef.current.get(envelope.senderId);
        return {
          spectator: senderIsSpectator({
            claimed: claim.spectator === true || spectatorsRef.current.has(envelope.senderId),
            playerId: claim.playerId ?? joined?.playerId,
            roster: partyRoster(roomId),
          }),
          seat: resolveSenderSeat(joined?.seat, claim.seat),
        };
      };

      switch (action.type) {
        case 'INTENT': {
          if (!isHost) break;
          const from = {
            ...sender(action),
            continuesDrag: drags.continues(envelope.senderId, action.action),
          };
          if (acceptIntent(action.action, from, gameRef.current)) {
            drags.note(envelope.senderId, action.action, gameRef.current.widgets);
            dispatch(prepareHostAction(action.action, gameRef.current, from.seat));
          }
          break;
        }
        case 'STATE_DELTA':
          if (isHost) break;
          enqueue(async () => {
            const applied =
              seqRef.current !== null && hostRef.current !== null
                ? { host: hostRef.current, seq: seqRef.current }
                : null;
            const verdict = classifyDelta(applied, action.seq, envelope.senderId);
            if (verdict === 'resync') await resync();
            if (verdict !== 'apply') return;
            const widgets = await hands.open(action.delta.widgets, action.sealed, seat);
            dispatch({ type: 'APPLY_REMOTE_DELTA', payload: { ...action.delta, widgets } });
            seqRef.current = action.seq;
          });
          break;
        case 'STATE_SNAPSHOT':
          if (isHost) break;
          enqueue(async () => {
            await hands.acceptHostKey(action.hostKey);
            const widgets = await hands.open(action.state.widgets, action.sealed, seat);
            dispatch({ type: 'LOAD_GAME', payload: { ...action.state, widgets } });
            seqRef.current = action.seq;
            hostRef.current = envelope.senderId;
            onSnapshotRef.current?.();
            // A reloaded host lost this seat's key: without it the hand only shows backs (#924).
            if (seatKeyMissing(seat, action) && keyResentToRef.current !== envelope.senderId) {
              keyResentToRef.current = envelope.senderId;
              await requestSnapshot();
            }
          });
          break;
        case 'REQUEST_SNAPSHOT': {
          if (!isHost) break;
          if (action.spectator) spectatorsRef.current.add(envelope.senderId);
          else spectatorsRef.current.delete(envelope.senderId);
          // Keep what the device joined with when a request leaves a field out.
          const prev = joinedRef.current.get(envelope.senderId);
          joinedRef.current.set(envelope.senderId, {
            seat: action.seat ?? prev?.seat,
            playerId: action.playerId ?? prev?.playerId,
          });
          enqueue(async () => {
            if (typeof action.seat === 'number' && action.publicKey) {
              await hands.registerSeat(action.seat, action.publicKey);
            }
            await sendSnapshot();
          });
          break;
        }
        case 'FLICK_CARD_TO_TABLE': {
          const flick: TabletopAction = {
            type: 'ANIMATE_CARD_TO_TABLE',
            payload: { cardId: action.cardId, targetHolderId: action.targetHolderId },
          };
          // Others only animate; the host's delta is the truth (#685: own cards only).
          const s = isHost ? sender({ seat: action.senderSeat }) : null;
          if (!s || (!s.spectator && authorizeSeatIntent(flick, s, gameRef.current))) {
            dispatch(flick);
          }
          break;
        }
        case 'RETURN_TO_LOBBY':
          onReturnToLobby?.();
          break;
      }
    },
    [
      senderId,
      isHost,
      roomId,
      dispatch,
      onReturnToLobby,
      enqueue,
      hands,
      drags,
      seat,
      resync,
      requestSnapshot,
      sendSnapshot,
    ],
  );

  const { publish } = useMultiChannelSync<TabletopSyncEnvelope>({
    channelId: roomId,
    broadcastPrefix: 'galaxy_tabletop',
    mailbox,
    onMessage: handleIncomingMessage,
    enabled: Boolean(roomId),
  });

  const broadcastAction = useCallback(
    (action: TabletopSyncAction) => {
      if (!roomId) return;
      publish({ type: 'TABLETOP_SYNC', roomId, senderId, action, timestamp: Date.now() });
    },
    [publish, roomId, senderId],
  );

  useEffect(() => {
    broadcastActionRef.current = broadcastAction;
  }, [broadcastAction]);

  // Host: broadcast every state change (own actions and applied intents) as a delta.
  useEffect(() => {
    gameRef.current = game;
    const promoted = isHost && !wasHostRef.current;
    if (!isHost && wasHostRef.current) {
      // Another device hosts now: start over from its snapshot.
      seqRef.current = null;
      hostRef.current = null;
      hands.forgetSeatKeys();
    }
    wasHostRef.current = isHost;
    if (!isHost || !roomId) return;
    const prev = lastSentGameRef.current;
    lastSentGameRef.current = game;
    const seq = (seqRef.current ?? 0) + 1;
    // A new host sends the whole table: the others have no sequence of this device yet.
    if (promoted || prev.id !== game.id) {
      seqRef.current = seq;
      enqueue(async () => {
        broadcastAction({ type: 'STATE_SNAPSHOT', ...(await hands.outgoingSnapshot(game)), seq });
      });
      return;
    }
    const delta = diffGame(prev, game);
    if (!delta) return;
    seqRef.current = seq;
    enqueue(async () => {
      broadcastAction({
        type: 'STATE_DELTA',
        ...(await hands.outgoingDelta(delta, game, prev)),
        seq,
      });
    });
  }, [game, isHost, roomId, broadcastAction, enqueue, hands]);

  // When joining as non-host, request snapshot from host (after the local load, see `ready`)
  useEffect(() => {
    if (!roomId || isHost || !ready) return;
    enqueue(requestSnapshot);
  }, [roomId, isHost, ready, broadcastAction, enqueue, requestSnapshot]);

  // While no broker was connected, a phone's direct link was lost (#2121) or the host page had lost
  // its room listener (#2162), own deltas or moves were dropped (#1304) or the host's missed (#1330),
  // and nothing tells before the next one: bring both sides back to the host's table.
  useEffect(() => {
    if (!roomId || !(isHost || ready)) return;
    return mailbox.onBack(roomId, () => enqueue(isHost ? sendSnapshot : requestSnapshot));
  }, [mailbox, roomId, isHost, ready, enqueue, sendSnapshot, requestSnapshot]);

  /** Dispatch for UI components: applies locally and, on non-host devices, sends the intent. */
  const syncedDispatch = useCallback<React.Dispatch<TabletopAction>>(
    (action) => {
      if (spectator && isSyncedIntent(action)) return;
      // Which seat chip is chosen is a view choice of this device; the host never takes it.
      const isIntent = isSyncedIntent(action) && action.type !== 'SELECT_SEAT';
      // The same check as the host's: applying what it rejects would only show a move that never
      // happened, and no delta would take it back.
      if (roomId && !isHost && isIntent) {
        const me = { spectator, seat, continuesDrag: drags.continues(senderId, action) };
        if (!acceptIntent(action, me, gameRef.current)) return;
      }
      if (roomId && isIntent) drags.note(senderId, action, gameRef.current.widgets);
      // The host (and a device without room) decides random results itself (ADR-0005).
      dispatch(
        (isHost || !roomId) && isSyncedIntent(action)
          ? prepareHostAction(action, gameRef.current, seat ?? undefined)
          : action,
      );
      if (roomId && !isHost && isIntent) {
        broadcastAction({
          type: 'INTENT',
          action,
          ...(spectator ? { spectator } : {}),
          ...(seat !== null ? { seat } : {}),
          playerId: universalPartyManager.getMyPlayerId(),
        });
      }
    },
    [dispatch, roomId, isHost, broadcastAction, spectator, seat, drags, senderId],
  );

  return { broadcastAction, syncedDispatch, senderId };
}
