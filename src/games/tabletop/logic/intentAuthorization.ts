/**
 * Per-seat intent authorization on the host [ID: LOGIC-TABLETOP-INTENT-AUTH]
 *
 * The host applies a phone's intent only if it stays within that phone's seat (#685, ADR-0005
 * decision 4): editor actions are host-only, a phone never touches or fills another seat's hand
 * and never hands a hidden zone (or anything else) to a different owner. The seat is the claim
 * the phone made when it joined; see `docs/tech/tabletop-engine.md` for the residual risk. What
 * the host locked for players (#926, `playerLocks.ts`) is off limits too.
 */
import type { TabletopAction } from './tabletopReducer';
import type { HolderWidget, TabletopGameDefinition, TabletopWidget } from './types';
import { isHandHolder } from './handHolder';
import { privateCardOwners } from './handPrivacy';
import { turnSeatIndex } from './turnOrder';
import { usesPlayerLock } from './playerLocks';

/** Who sent an intent, as the host knows it. `seat` null = no seat (owns no hand, no zone). */
export interface IntentSender {
  spectator: boolean;
  seat: number | null;
}

/** Editor and host-UI actions: they rewrite widgets, the table or the host's seat wholesale. */
const HOST_ONLY_ACTIONS = new Set<TabletopAction['type']>([
  'PATCH_WIDGETS',
  'ADD_WIDGET',
  'ADD_WIDGETS',
  'DELETE_WIDGETS',
  'UPDATE_TABLE',
  'APPLY_EDIT_DELTA',
  'SELECT_SEAT',
  'LOCK_HAND_REQUESTS',
  'SET_PLAYER_AREAS',
]);

export const isHostOnlyAction = (action: TabletopAction): boolean =>
  HOST_ONLY_ACTIONS.has(action.type);

type Widgets = Record<string, TabletopWidget>;

/** Seat that owns a hand holder, or undefined for anything else (incl. ownerless hands). */
function handOwner(widget: TabletopWidget | undefined): number | undefined {
  if (!widget || widget.type !== 'holder') return undefined;
  const holder = widget as HolderWidget;
  return typeof holder.ownerSeat === 'number' && isHandHolder(holder)
    ? holder.ownerSeat
    : undefined;
}

/** A seat's own button (`ownerSeat`): only that seat may press it. */
const buttonSeat = (w: TabletopWidget | undefined): number | undefined =>
  w?.type === 'button' && typeof w.ownerSeat === 'number' ? w.ownerSeat : undefined;

/** Widgets an action reads or changes, and the holders it puts something into. */
function touchedIds(action: TabletopAction, widgets: Widgets): { ids: string[]; into: string[] } {
  switch (action.type) {
    case 'MOVE_WIDGET':
      return { ids: [action.payload.id], into: [] };
    case 'FLIP_CARD':
    case 'ROTATE_CARD':
    case 'RETURN_CARD_TO_DECK':
    case 'PLAY_CARD_FROM_HAND':
      return { ids: [action.payload.cardId], into: [] };
    case 'SHUFFLE_DECK':
      return { ids: [action.payload.deckId, ...(action.payload.newCardIds ?? [])], into: [] };
    case 'DRAW_CARD': {
      const { cardId, targetHolderId, position } = action.payload;
      // Without target or position the reducer falls back to the first hand holder.
      const fallback = Object.values(widgets).find((w) => w.type === 'holder' && isHandHolder(w));
      const into = targetHolderId ?? (position ? undefined : fallback?.id);
      return { ids: cardId ? [cardId] : [], into: into ? [into] : [] };
    }
    case 'DRAW_FROM_BAG':
      return {
        ids: [],
        into: action.payload.targetHolderId ? [action.payload.targetHolderId] : [],
      };
    case 'SNAP_TO_HOLDER':
      // The target may be a card (stacking): it must not lie in another seat's hand.
      return {
        ids: [action.payload.widgetId, action.payload.holderId],
        into: [action.payload.holderId],
      };
    case 'STACK_CARDS':
      return { ids: [action.payload.cardId, action.payload.targetId], into: [] };
    case 'SET_STACK_DISPLAY':
      return { ids: [action.payload.deckId], into: [] };
    case 'ANIMATE_CARD_TO_TABLE':
      return { ids: [action.payload.cardId], into: [action.payload.targetHolderId] };
    case 'TAKE_PIECE_FROM_SUPPLY':
      return { ids: [action.payload.pieceId], into: [] };
    case 'MOVE_WIDGETS':
    case 'FLIP_WIDGETS':
    case 'ROTATE_WIDGETS':
      return { ids: action.payload.ids, into: [] };
    case 'SCALE_WIDGETS':
    case 'RESET_WIDGET_SCALE':
    case 'SET_Z_ORDER':
      return { ids: action.payload.widgetIds, into: [] };
    case 'SET_WIDGET_SHOW_ALWAYS':
    case 'NEXT_STATE':
    case 'SET_STATE':
      return { ids: [action.payload.widgetId], into: [] };
    case 'RUN_ROUTINE':
      return { ids: [action.payload.buttonId], into: [] };
    default:
      return { ids: [], into: [] };
  }
}

/** Hidden-zone actions: only zones the sender's seat owns, never a change of owner. */
function zoneAllowed(
  action: TabletopAction,
  game: Pick<TabletopGameDefinition, 'hiddenZones'>,
  seat: number | null,
): boolean | undefined {
  const own = (id: string) => seat !== null && game.hiddenZones?.[id]?.ownerSeat === seat;
  switch (action.type) {
    case 'ADD_HIDDEN_ZONE':
      return seat !== null && action.payload.zone.ownerSeat === seat;
    case 'UPDATE_HIDDEN_ZONE':
      return own(action.payload.id) && !('ownerSeat' in action.payload.changes);
    case 'MOVE_HIDDEN_ZONE':
    case 'RESIZE_HIDDEN_ZONE':
    case 'REMOVE_HIDDEN_ZONE':
    case 'TOGGLE_ZONE_REVEAL':
      return own(action.payload.id);
    default:
      return undefined;
  }
}

/**
 * A phone may only pass its own turn on (`NEXT_TURN` without a target); everything else about
 * turns runs through a button routine, which the game's author wrote.
 */
function turnAllowed(
  action: TabletopAction,
  widgets: Widgets,
  seat: number | null,
): boolean | undefined {
  if (action.type !== 'NEXT_TURN') return undefined;
  const { seat: target, step } = action.payload;
  return seat !== null && target === undefined && step !== -1 && turnSeatIndex(widgets) === seat;
}

/**
 * Hand requests (#557): a seat asks, extends, withdraws or dismisses only its own requests
 * (`from`) and answers only those addressed to its hand (`to`); never to itself.
 */
function handRequestAllowed(action: TabletopAction, seat: number | null): boolean | undefined {
  if (action.type !== 'HAND_REQUEST') return undefined;
  const { from, to, op } = action.payload;
  if (seat === null || from === to) return false;
  return op === 'answer' ? to === seat : from === seat;
}

/**
 * Whether a seated, non-spectator sender may apply this action on the host's game. Spectator,
 * local-only and redacted checks stay in `acceptIntent` (`syncProtocol.ts`).
 */
export function authorizeSeatIntent(
  action: TabletopAction,
  sender: IntentSender,
  game: Pick<TabletopGameDefinition, 'widgets' | 'hiddenZones' | 'lockedHandRequests'>,
): boolean {
  if (sender.spectator || isHostOnlyAction(action)) return false;
  if (usesPlayerLock(action, game)) return false;
  // Dealing reaches every hand by design (#956); it gives the sender no say over which cards.
  if (action.type === 'DEAL') return sender.seat !== null;
  const zone = zoneAllowed(action, game, sender.seat);
  if (zone !== undefined) return zone;
  const request = handRequestAllowed(action, sender.seat);
  if (request !== undefined) return request;

  const widgets = game.widgets ?? {};
  const turn = turnAllowed(action, widgets, sender.seat);
  if (turn !== undefined) return turn;
  const owners = privateCardOwners(widgets);
  const foreign = (seat: number | undefined) => seat !== undefined && seat !== sender.seat;
  const foreignButton = (w: TabletopWidget | undefined) => foreign(buttonSeat(w));
  const { ids, into } = touchedIds(action, widgets);
  const ownSeat = (id: string) =>
    foreign(owners.get(id)) || foreign(handOwner(widgets[id])) || foreignButton(widgets[id]);
  if (ids.some(ownSeat)) return false;
  return !into.some((id) => foreign(handOwner(widgets[id])));
}
