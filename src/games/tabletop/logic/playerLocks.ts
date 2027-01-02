/**
 * Functions the host locked for players [ID: LOGIC-TABLETOP-PLAYER-LOCKS]
 *
 * #926: the host turns single functions off for the phones. A widget with `lockedForPlayers`
 * offers nothing on a phone (a deck no draw button, a die no roll, a holder is no play target,
 * a counter no buttons) and a phone may not touch it or anything lying in it. The hand requests
 * "see cards" and "give cards" can be locked as a whole (`lockedHandRequests`); answers to open
 * requests stay possible. Phones leave locked things out of their controls and drop such intents;
 * the host rejects them (`authorizeSeatIntent`). The host's own device is never limited.
 */
import type { TabletopAction } from './tabletopReducer';
import type { DeckWidget, HolderWidget, TabletopGameDefinition, TabletopWidget } from './types';
import type { HandRequestKind } from './handRequests';
import { isHandHolder, isSupplyReserveHolder } from './boardFilter';
import { holderOfDeck } from './holderPile';
import { pieceDrop } from './reducers/pieceReducer';

declare module './types' {
  interface BaseWidget {
    /** #926: players may not use it from their phones; the host and the TV still show it. */
    lockedForPlayers?: boolean;
  }
  interface TabletopGameDefinition {
    /** #926: hand request kinds players may not start ("see cards", "give cards"). */
    lockedHandRequests?: HandRequestKind[];
  }
}

export const HAND_REQUEST_KINDS: readonly HandRequestKind[] = ['view', 'offer'];

/** `table` places a supply piece taken without a position (the full game always has one). */
type LockGame = Pick<TabletopGameDefinition, 'widgets' | 'lockedHandRequests'> &
  Partial<Pick<TabletopGameDefinition, 'table'>>;

export const isLockedForPlayers = (widget: TabletopWidget | undefined): boolean =>
  widget?.lockedForPlayers === true;

export const handRequestLocked = (game: LockGame, kind: HandRequestKind): boolean =>
  game.lockedHandRequests?.includes(kind) ?? false;

/** Keeps the known kinds, each once; `undefined` when nothing is locked. */
export function sanitizeLockedHandRequests(raw: unknown): HandRequestKind[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const kinds = HAND_REQUEST_KINDS.filter((kind) => raw.includes(kind));
  return kinds.length > 0 ? kinds : undefined;
}

const present = (...ids: (string | undefined)[]): string[] =>
  ids.filter((id): id is string => typeof id === 'string');

/**
 * Where a dropped piece goes: the target and, for a deck, the holder it lies in. Imported piles
 * name no `parent`, so `containerOf` misses that holder (#2708).
 */
function dropIds(widgets: Record<string, TabletopWidget>, targetId?: string): string[] {
  const target = targetId === undefined ? undefined : widgets[targetId];
  return present(targetId, target?.type === 'deck' ? holderOfDeck(widgets, target)?.id : undefined);
}

/** Every widget an action uses: the pieces it moves and the decks, dice or holders it works on. */
function usedIds(action: TabletopAction, game: LockGame): string[] {
  switch (action.type) {
    // These land in the deck or holder under the drop position, which the reducer finds itself.
    case 'PLAY_CARD_FROM_HAND':
    case 'TAKE_PIECE_FROM_SUPPLY': {
      const table = game.table ?? { width: 0, height: 0 };
      const target = pieceDrop(game.widgets ?? {}, table, action)?.targetId;
      const piece =
        action.type === 'PLAY_CARD_FROM_HAND' ? action.payload.cardId : action.payload.pieceId;
      return [...present(piece), ...dropIds(game.widgets ?? {}, target)];
    }
    case 'MOVE_WIDGET':
      return [action.payload.id];
    case 'FLIP_CARD':
    case 'ROTATE_CARD':
      return [action.payload.cardId];
    case 'RETURN_CARD_TO_DECK':
      return [action.payload.cardId, action.payload.deckId];
    case 'SHUFFLE_DECK':
    case 'SET_STACK_DISPLAY':
    case 'DEAL':
      return [action.payload.deckId];
    case 'DRAW_CARD':
      return present(action.payload.deckId, action.payload.cardId, action.payload.targetHolderId);
    case 'DRAW_FROM_BAG':
      return present(action.payload.bagId, action.payload.targetHolderId);
    case 'SNAP_TO_HOLDER':
      return [action.payload.widgetId, ...dropIds(game.widgets ?? {}, action.payload.holderId)];
    case 'STACK_CARDS':
      return [action.payload.cardId, action.payload.targetId];
    case 'ANIMATE_CARD_TO_TABLE':
      return [action.payload.cardId, action.payload.targetHolderId];
    case 'UPDATE_COUNTER':
      return [action.payload.counterId];
    case 'ROLL_DIE':
      return [action.payload.dieId];
    case 'TOGGLE_TIMER':
    case 'RESET_TIMER':
      return [action.payload.timerId];
    case 'SPIN_SPINNER':
      return [action.payload.spinnerId];
    case 'RUN_ROUTINE':
      return [action.payload.buttonId];
    case 'NEXT_STATE':
    case 'SET_STATE':
    case 'SET_WIDGET_SHOW_ALWAYS':
      return [action.payload.widgetId];
    case 'MOVE_WIDGETS':
    case 'FLIP_WIDGETS':
    case 'ROTATE_WIDGETS':
      return action.payload.ids;
    case 'SCALE_WIDGETS':
    case 'RESET_WIDGET_SCALE':
    case 'SET_Z_ORDER':
      return action.payload.widgetIds;
    default:
      return [];
  }
}

/** The holder or deck a widget lies in, if any. */
function containerOf(widgets: Record<string, TabletopWidget>, id: string): TabletopWidget | null {
  const parent = widgets[id]?.parent;
  if (parent && widgets[parent]) return widgets[parent];
  for (const w of Object.values(widgets)) {
    if (w.type === 'holder' && (w as HolderWidget).childIds?.includes(id)) return w;
    if (w.type === 'deck' && (w as DeckWidget).cardIds?.includes(id)) return w;
  }
  return null;
}

/** Whether a phone's action uses something the host locked for players. */
export function usesPlayerLock(action: TabletopAction, game: LockGame): boolean {
  if (action.type === 'HAND_REQUEST') {
    const { op } = action.payload;
    if (op === 'ask') return handRequestLocked(game, 'view');
    if (op === 'offer') return handRequestLocked(game, 'offer');
    return false;
  }
  const widgets = game.widgets ?? {};
  if (!Object.values(widgets).some(isLockedForPlayers)) return false;
  return usedIds(action, game).some(
    (id) =>
      isLockedForPlayers(widgets[id]) || isLockedForPlayers(containerOf(widgets, id) ?? undefined),
  );
}

/** Sections of the host's "Player functions" dialog, in order, and the widget types in each. */
const LOCK_GROUPS = [
  { group: 'decks', types: ['deck'] },
  { group: 'holders', types: ['holder'] },
  { group: 'dice', types: ['die'] },
  { group: 'counters', types: ['counter'] },
  { group: 'tools', types: ['bag', 'button', 'timer', 'spinner'] },
] as const;

export type LockGroup = (typeof LOCK_GROUPS)[number]['group'];

/** A holder the host can lock: a play area on the table, not a hand or a hidden supply. */
const lockableHolder = (holder: HolderWidget): boolean =>
  !isHandHolder(holder) && !isSupplyReserveHolder(holder);

/** The widgets the host can lock or rename, by section, each sorted by name; empty ones left out. */
export function lockableWidgets(
  widgets: Record<string, TabletopWidget>,
): { group: LockGroup; widgets: TabletopWidget[] }[] {
  const name = (w: TabletopWidget) => w.label || w.id;
  return LOCK_GROUPS.map(({ group, types }) => ({
    group,
    widgets: Object.values(widgets)
      .filter((w) => (types as readonly string[]).includes(w.type))
      .filter((w) => w.type !== 'holder' || lockableHolder(w as HolderWidget))
      .sort((a, b) => name(a).localeCompare(name(b))),
  })).filter((section) => section.widgets.length > 0);
}
