/**
 * Reducer for state transitions in Tabletop games [ID: GAME-TABLETOP-REDUCER]
 */
import type {
  TabletopGameDefinition,
  CardWidget,
  DeckWidget,
  HolderWidget,
  CounterWidget,
  DieWidget,
  SeatWidget,
  HiddenZone,
  TabletopTableConfig,
  TabletopWidget,
  ButtonWidget,
} from './types';
import { applyLayout, layoutHolderChildren } from './holderLayout';
import { applyGameDelta, type GameDelta } from './stateDelta';
import { isHandHolder, normalizeHandHolders } from './handHolder';
import { removeFromHolderAndUpdateHand } from './reducers/holderMembership';
import { removeFromDecks } from './reducers/deckMembership';
import { normalizeDeg } from './angle';
import { deckReducer, placeCardInDeck } from './reducers/deckReducer';
import { stackReducer, type StackDisplay } from './reducers/stackReducer';
import { bagReducer } from './reducers/bagReducer';
import { pieceReducer } from './reducers/pieceReducer';
import { viewReducer } from './reducers/viewReducer';
import { editReducer } from './reducers/editReducer';
import { tableToolReducer } from './reducers/tableToolReducer';
import { runRoutine, MAX_STEPS_PER_ACTION, type RoutineContext } from './routineRunner';
import { dealActions } from './dealCards';
import { runTriggers } from './routineTriggers';
import { seededRng } from './rng';
import { moveTurn, seatIndexOf } from './turnOrder';
import { raiseWidget, type ZOrderOp } from './zOrder';
import type { WidgetPatch } from './widgetEdits';
import { selectionReducer } from './reducers/selectionReducer';
import { gestureOf } from './dragGesture';
import type { HandRequestKind, HandRequestOp } from './handRequests';
import { handRequestReducer } from './reducers/handRequestReducer';
import type { AreaSeat, PlayerAreaMode } from './playerAreas';
import { localId } from '../../../lib/secureRandom';

export interface FlyingCardAnimation {
  id: string;
  cardId: string;
  targetHolderId: string;
  startTime: number;
}

export interface TabletopGameState {
  game: TabletopGameDefinition;
  flyingCards: FlyingCardAnimation[];
  currentSeatId?: string;
  /** Drag gesture of the last action (`dragGesture.ts`); the undo history merges by it. */
  gesture?: string;
}

/**
 * What the host adds to an action before applying it (`hostActions.ts`): the seed every random
 * result of this action is drawn from, and the seat of the device that sent it. Never trusted
 * from a phone; the host overwrites it.
 */
export interface HostStamp {
  seed: number;
  /** Sender's seat; null = a sender without seat; absent = this device's own viewer. */
  seat?: number | null;
  now: number;
}

export type TabletopAction = TabletopActionBody & { host?: HostStamp };

type TabletopActionBody =
  | { type: 'LOAD_GAME'; payload: TabletopGameDefinition }
  | {
      type: 'MOVE_WIDGET';
      payload: { id: string; x: number; y: number; zIndex?: number; gesture?: string };
    }
  | { type: 'FLIP_CARD'; payload: { cardId: string } }
  /** `order`: the shuffled result, decided by the host; ignored unless it is the same cards. */
  | {
      type: 'SHUFFLE_DECK';
      payload: { deckId: string; newCardIds?: string[]; order?: string[] };
    }
  | {
      type: 'DRAW_CARD';
      payload: {
        deckId: string;
        cardId?: string;
        targetHolderId?: string;
        position?: { x: number; y: number };
        /** Only with `position`: false keeps the drawn card hidden (dragged off a deck). */
        faceUp?: boolean;
      };
    }
  | {
      type: 'DRAW_FROM_BAG';
      payload: {
        bagId: string;
        position?: { x: number; y: number };
        spawnedId?: string;
        targetHolderId?: string;
      };
    }
  | { type: 'SNAP_TO_HOLDER'; payload: { widgetId: string; holderId: string; gesture?: string } }
  /** A card dropped on another card builds a stack (a pile deck) from both (#558). */
  | { type: 'STACK_CARDS'; payload: { cardId: string; targetId: string } }
  | { type: 'SET_STACK_DISPLAY'; payload: { deckId: string; display: StackDisplay } }
  | { type: 'APPLY_REMOTE_DELTA'; payload: GameDelta }
  /** Undo/redo from the editor; unlike APPLY_REMOTE_DELTA it is synced as an intent. */
  | { type: 'APPLY_EDIT_DELTA'; payload: GameDelta }
  | { type: 'PATCH_WIDGETS'; payload: { patches: Record<string, WidgetPatch> } }
  | { type: 'ADD_WIDGET'; payload: { widget: TabletopWidget } }
  | { type: 'ADD_WIDGETS'; payload: { widgets: TabletopWidget[] } }
  | { type: 'TOGGLE_TIMER'; payload: { timerId: string; now: number } }
  | { type: 'RESET_TIMER'; payload: { timerId: string } }
  | { type: 'SPIN_SPINNER'; payload: { spinnerId: string; index?: number } }
  | { type: 'NEXT_STATE'; payload: { widgetId: string } }
  | { type: 'SET_STATE'; payload: { widgetId: string; index: number } }
  /** Gives `seat` the turn, or moves it `step` seats on (default 1); writes `seat.turn`. */
  | { type: 'NEXT_TURN'; payload: { seat?: number; step?: 1 | -1 } }
  | { type: 'RUN_ROUTINE'; payload: { buttonId: string; now: number } }
  /** Cards to every hand, one intent so a phone may send it (#956); expanded by the reducer. */
  | { type: 'DEAL'; payload: { deckId: string; perHand: number } }
  | { type: 'DELETE_WIDGETS'; payload: { ids: string[] } }
  | { type: 'UPDATE_TABLE'; payload: { changes: Partial<TabletopTableConfig> } }
  /** Host only (#926): the hand request kinds players may no longer start. */
  | { type: 'LOCK_HAND_REQUESTS'; payload: { kinds: HandRequestKind[] } }
  /** Host only (#928): what areas players get; `seats` are the room's players. */
  | { type: 'SET_PLAYER_AREAS'; payload: { mode: PlayerAreaMode; seats: AreaSeat[] } }
  | { type: 'RETURN_CARD_TO_DECK'; payload: { cardId: string; deckId: string } }
  | { type: 'UPDATE_COUNTER'; payload: { counterId: string; delta: number } }
  | { type: 'ROLL_DIE'; payload: { dieId: string; value?: number } }
  | { type: 'ROTATE_CARD'; payload: { cardId: string; angle?: number; deltaDegrees?: number } }
  | { type: 'ANIMATE_CARD_TO_TABLE'; payload: { cardId: string; targetHolderId: string } }
  | { type: 'FINISH_ANIMATION'; payload: { animationId: string } }
  | { type: 'SELECT_SEAT'; payload: { seatId: string; playerName?: string } }
  | {
      type: 'TAKE_PIECE_FROM_SUPPLY';
      payload: { pieceId: string; targetPosition?: { x: number; y: number } };
    }
  | { type: 'PLAY_CARD_FROM_HAND'; payload: { cardId: string; position: { x: number; y: number } } }
  /** Selection actions (#701): every unlocked widget moves by the same offset (clamped as a group). */
  | { type: 'MOVE_WIDGETS'; payload: { ids: string[]; dx: number; dy: number } }
  | { type: 'FLIP_WIDGETS'; payload: { ids: string[] } }
  | { type: 'ROTATE_WIDGETS'; payload: { ids: string[]; deltaDegrees: number } }
  | { type: 'SCALE_WIDGETS'; payload: { widgetIds: string[]; factor: number } }
  | { type: 'RESET_WIDGET_SCALE'; payload: { widgetIds: string[] } }
  | { type: 'SET_Z_ORDER'; payload: { widgetIds: string[]; op: ZOrderOp } }
  | { type: 'SET_WIDGET_SHOW_ALWAYS'; payload: { widgetId: string; showAlways: boolean } }
  | { type: 'ADD_HIDDEN_ZONE'; payload: { zone: HiddenZone } }
  | { type: 'UPDATE_HIDDEN_ZONE'; payload: { id: string; changes: Partial<HiddenZone> } }
  | { type: 'REMOVE_HIDDEN_ZONE'; payload: { id: string } }
  | { type: 'MOVE_HIDDEN_ZONE'; payload: { id: string; dx: number; dy: number } }
  | {
      type: 'RESIZE_HIDDEN_ZONE';
      payload: { id: string; x: number; y: number; width: number; height: number };
    }
  | { type: 'TOGGLE_ZONE_REVEAL'; payload: { id: string } }
  /** Requests between seats about hand cards (#557); authorized per op in `intentAuthorization.ts`. */
  | { type: 'HAND_REQUEST'; payload: HandRequestOp };

/** Actions that never fire routine triggers: loading, remote results, editing, local UI. */
const NO_TRIGGER_ACTIONS = new Set<TabletopAction['type']>([
  'LOAD_GAME',
  'APPLY_REMOTE_DELTA',
  'APPLY_EDIT_DELTA',
  'PATCH_WIDGETS',
  'ADD_WIDGET',
  'ADD_WIDGETS',
  'DELETE_WIDGETS',
  'UPDATE_TABLE',
  'LOCK_HAND_REQUESTS',
  'SET_PLAYER_AREAS',
  'FINISH_ANIMATION',
  'SELECT_SEAT',
  // Triggers run per dealt card instead (`case 'DEAL'`).
  'DEAL',
]);

/** Longer than the flight animation (0.45 s, `FlyingCardsLayer`). */
const FLIGHT_MS = 1000;

/** Whether a card flight can still be on screen at `now`. */
export const isFlightLive = (flight: FlyingCardAnimation, now: number): boolean =>
  now - flight.startTime < FLIGHT_MS;

/** Seeded randomness and caller seat for routines run by this action. */
function routineContext(state: TabletopGameState, action: TabletopAction): RoutineContext {
  const host = action.host;
  return {
    rng: host ? seededRng(host.seed) : Math.random,
    seat:
      host?.seat !== undefined ? host.seat : seatIndexOf(state.game.widgets, state.currentSeatId),
    now: action.type === 'RUN_ROUTINE' ? action.payload.now : (host?.now ?? Date.now()),
    budget: { steps: MAX_STEPS_PER_ACTION },
  };
}

/**
 * The table reducer: applies the action, then runs the routines of buttons whose triggers the
 * action fired (`routineTriggers.ts`), and records the action's drag gesture (#684). Remote
 * deltas never fire triggers; they carry the results.
 */
export function tabletopReducer(
  state: TabletopGameState,
  action: TabletopAction,
): TabletopGameState {
  const ctx = routineContext(state, action);
  const apply = (s: TabletopGameState, a: TabletopAction) => applyAction(s, a, ctx);
  const applied = apply(state, action);
  const next =
    applied === state || NO_TRIGGER_ACTIONS.has(action.type)
      ? applied
      : runTriggers(state, applied, ctx, apply);
  const gesture = gestureOf(action);
  return next.gesture === gesture ? next : { ...next, gesture };
}

function applyAction(
  state: TabletopGameState,
  action: TabletopAction,
  ctx: RoutineContext,
): TabletopGameState {
  switch (action.type) {
    case 'LOAD_GAME':
      return {
        game: normalizeHandHolders(action.payload),
        flyingCards: [],
      };

    case 'APPLY_REMOTE_DELTA':
    case 'APPLY_EDIT_DELTA':
      return { ...state, game: applyGameDelta(state.game, action.payload) };

    case 'MOVE_WIDGET': {
      const widget = state.game.widgets[action.payload.id];
      if (!widget) return state;

      const widgets = { ...state.game.widgets };

      // Remove from any parent holder that references it via parent property
      if (widget.parent && widgets[widget.parent] && widgets[widget.parent].type === 'holder') {
        const parentHolder = widgets[widget.parent] as HolderWidget;
        widgets[widget.parent] = {
          ...parentHolder,
          childIds: (parentHolder.childIds || []).filter((id) => id !== action.payload.id),
        };
      }

      // Remove from any holder or deck that contains it
      removeFromHolderAndUpdateHand(widgets, action.payload.id);
      removeFromDecks(widgets, action.payload.id);

      const previousParent = widget.parent || widget.supplyHolderId;
      widgets[action.payload.id] = {
        ...widget,
        parent: undefined,
        supplyHolderId: previousParent,
        x: action.payload.x,
        y: action.payload.y,
        zIndex: action.payload.zIndex ?? widget.zIndex,
        movable: true,
        ...(widget.type === 'card' ? { inPile: false, pileId: undefined } : {}),
      };

      // A moved widget goes to the top unless the caller fixed a zIndex or it keeps its layer.
      const stacked =
        action.payload.zIndex === undefined && !widget.keepZOrder
          ? raiseWidget(widgets, action.payload.id)
          : widgets;

      return {
        ...state,
        game: {
          ...state.game,
          widgets: stacked,
        },
      };
    }

    case 'FLIP_CARD': {
      const widget = state.game.widgets[action.payload.cardId];
      if (!widget || widget.type !== 'card') return state;
      const card = widget as CardWidget;
      const nextFaceUp = !card.faceUp;

      return {
        ...state,
        game: {
          ...state.game,
          widgets: {
            ...state.game.widgets,
            [card.id]: {
              ...card,
              faceUp: nextFaceUp,
              activeFace: nextFaceUp ? 1 : 0,
            },
          },
        },
      };
    }

    case 'ROTATE_CARD': {
      const widget = state.game.widgets[action.payload.cardId];
      if (
        !widget ||
        (widget.type !== 'card' && widget.type !== 'token' && widget.type !== 'holder')
      )
        return state;
      const currentRot =
        typeof (widget as CardWidget).rotation === 'number' ? (widget as CardWidget).rotation : 0;
      const delta = action.payload.deltaDegrees ?? action.payload.angle ?? 60;
      const nextRot = normalizeDeg(currentRot + delta);

      return {
        ...state,
        game: {
          ...state.game,
          widgets: {
            ...state.game.widgets,
            [widget.id]: {
              ...widget,
              rotation: nextRot,
            },
          },
        },
      };
    }

    case 'SNAP_TO_HOLDER': {
      const { widgetId, holderId } = action.payload;
      const targetWidget = state.game.widgets[holderId];
      if (!targetWidget) return state;
      // Unknown ids are only valid as card ids still listed in a deck.
      if (
        !state.game.widgets[widgetId] &&
        !Object.values(state.game.widgets).some(
          (w) => w.type === 'deck' && (w as DeckWidget).cardIds.includes(widgetId),
        )
      ) {
        return state;
      }
      // Dropped on a loose card: both become a stack.
      if (targetWidget.type === 'card') {
        return stackReducer(state, {
          type: 'STACK_CARDS',
          payload: { cardId: widgetId, targetId: holderId },
        });
      }

      const card = state.game.widgets[widgetId] as CardWidget | undefined;
      const widgets = { ...state.game.widgets };

      let targetDeckId: string | undefined;
      if (targetWidget.type === 'deck') {
        targetDeckId = targetWidget.id;
      } else if (targetWidget.type === 'holder' && (targetWidget as HolderWidget).hasPileChild) {
        const pileChild = Object.values(widgets).find(
          (w) => w.type === 'deck' && w.parent === targetWidget.id,
        );
        if (pileChild) targetDeckId = pileChild.id;
      }

      if (targetDeckId && card && card.type === 'card') {
        const deck = widgets[targetDeckId] as DeckWidget;
        for (const [wId, w] of Object.entries(widgets)) {
          if (w.type === 'holder') {
            const h = w as HolderWidget;
            if (h.childIds.includes(widgetId)) {
              widgets[wId] = {
                ...h,
                childIds: h.childIds.filter((id) => id !== widgetId),
              };
            }
          }
        }
        placeCardInDeck(widgets, deck, card, widgetId);
        return {
          ...state,
          game: {
            ...state.game,
            widgets,
          },
        };
      }

      if (targetWidget.type !== 'holder') return state;
      const holder = targetWidget as HolderWidget;

      // Remove from any prior holder or deck
      removeFromHolderAndUpdateHand(widgets, widgetId);
      removeFromDecks(widgets, widgetId);

      // Add to new holder if not already present
      if (!holder.childIds.includes(widgetId)) {
        widgets[holderId] = {
          ...holder,
          childIds: [...holder.childIds, widgetId],
        };
      }

      // A card taken into a hand shows its face there, like a drawn or dealt one (#924).
      const moved = widgets[widgetId];
      if (moved?.type === 'card' && isHandHolder(holder) && !(moved as CardWidget).faceUp) {
        widgets[widgetId] = { ...moved, faceUp: true, activeFace: 1 } as CardWidget;
      }

      // Move widget coordinates to holder
      if (widgets[widgetId]) {
        const updatedHolder = widgets[holderId] as HolderWidget;
        applyLayout(widgets, layoutHolderChildren(updatedHolder, widgets, widgetId), holderId);
      }

      return {
        ...state,
        game: {
          ...state.game,
          widgets,
        },
      };
    }

    case 'UPDATE_COUNTER': {
      const counterWidget = state.game.widgets[action.payload.counterId];
      if (!counterWidget || counterWidget.type !== 'counter') return state;
      const counter = counterWidget as CounterWidget;

      if (!Number.isFinite(action.payload.delta)) return state;
      const newVal = counter.value + action.payload.delta;
      const clamped = Math.min(counter.max ?? Infinity, Math.max(counter.min ?? -Infinity, newVal));

      return {
        ...state,
        game: {
          ...state.game,
          widgets: {
            ...state.game.widgets,
            [counter.id]: {
              ...counter,
              value: clamped,
            },
          },
        },
      };
    }

    case 'ROLL_DIE': {
      const dieWidget = state.game.widgets[action.payload.dieId];
      if (!dieWidget || dieWidget.type !== 'die') return state;
      const die = dieWidget as DieWidget;

      const value = action.payload.value ?? Math.floor(ctx.rng() * die.sides) + 1;

      return {
        ...state,
        game: {
          ...state.game,
          widgets: {
            ...state.game.widgets,
            [die.id]: {
              ...die,
              currentValue: value,
              rollCount: (die.rollCount ?? 0) + 1,
            },
          },
        },
      };
    }

    case 'ANIMATE_CARD_TO_TABLE': {
      const animId = localId('anim', 6);
      const flying: FlyingCardAnimation = {
        id: animId,
        cardId: action.payload.cardId,
        targetHolderId: action.payload.targetHolderId,
        startTime: ctx.now,
      };

      // Also snap to holder immediately in state
      return applyAction(
        {
          ...state,
          // Without a mounted board nothing reports a flight as finished: drop the old ones here.
          flyingCards: [...state.flyingCards.filter((f) => isFlightLive(f, ctx.now)), flying],
        },
        {
          type: 'SNAP_TO_HOLDER',
          payload: { widgetId: action.payload.cardId, holderId: action.payload.targetHolderId },
        },
        ctx,
      );
    }

    case 'FINISH_ANIMATION': {
      return {
        ...state,
        flyingCards: state.flyingCards.filter((f) => f.id !== action.payload.animationId),
      };
    }

    case 'SELECT_SEAT': {
      const { seatId, playerName } = action.payload;
      const seatWidget = state.game.widgets[seatId];
      if (!seatWidget || seatWidget.type !== 'seat') {
        return { ...state, currentSeatId: seatId };
      }
      const seat = seatWidget as SeatWidget;
      return {
        ...state,
        currentSeatId: seatId,
        game: {
          ...state.game,
          widgets: {
            ...state.game.widgets,
            [seatId]: {
              ...seat,
              player: playerName || seat.player,
            },
          },
        },
      };
    }

    case 'STACK_CARDS':
    case 'SET_STACK_DISPLAY':
      return stackReducer(state, action);
    case 'SHUFFLE_DECK':
    case 'DRAW_CARD':
    case 'RETURN_CARD_TO_DECK':
      return deckReducer(state, action);
    case 'DRAW_FROM_BAG':
      return bagReducer(state, action);
    case 'DEAL': {
      // Each card is a draw of its own: triggers and their step budget apply per card.
      const { deckId, perHand } = action.payload;
      return dealActions(state.game.widgets, deckId, perHand).reduce((acc, draw) => {
        const cardCtx = { ...ctx, budget: { steps: MAX_STEPS_PER_ACTION } };
        const apply = (s: TabletopGameState, a: TabletopAction) => applyAction(s, a, cardCtx);
        return runTriggers(acc, apply(acc, draw), cardCtx, apply);
      }, state);
    }
    case 'TAKE_PIECE_FROM_SUPPLY':
    case 'PLAY_CARD_FROM_HAND':
      return pieceReducer(state, action, (s, a) => applyAction(s, a, ctx));
    case 'MOVE_WIDGETS':
    case 'FLIP_WIDGETS':
    case 'ROTATE_WIDGETS':
      return selectionReducer(state, action);
    case 'SCALE_WIDGETS':
    case 'RESET_WIDGET_SCALE':
    case 'SET_WIDGET_SHOW_ALWAYS':
    case 'SET_Z_ORDER':
    case 'ADD_HIDDEN_ZONE':
    case 'UPDATE_HIDDEN_ZONE':
    case 'MOVE_HIDDEN_ZONE':
    case 'RESIZE_HIDDEN_ZONE':
    case 'REMOVE_HIDDEN_ZONE':
    case 'TOGGLE_ZONE_REVEAL':
      return viewReducer(state, action);

    case 'PATCH_WIDGETS':
    case 'ADD_WIDGET':
    case 'ADD_WIDGETS':
    case 'DELETE_WIDGETS':
    case 'UPDATE_TABLE':
    case 'LOCK_HAND_REQUESTS':
    case 'SET_PLAYER_AREAS':
      return editReducer(state, action);

    case 'TOGGLE_TIMER':
    case 'RESET_TIMER':
    case 'SPIN_SPINNER':
    case 'NEXT_STATE':
    case 'SET_STATE':
      return tableToolReducer(state, action);

    case 'NEXT_TURN': {
      const widgets = moveTurn(state.game.widgets, action.payload);
      return widgets === state.game.widgets
        ? state
        : { ...state, game: { ...state.game, widgets } };
    }

    case 'HAND_REQUEST':
      return handRequestReducer(state, action.payload, ctx.rng, (s, a) => applyAction(s, a, ctx));

    case 'RUN_ROUTINE': {
      // The routine's steps are ordinary actions, applied in order on the device that owns state.
      const button = state.game.widgets[action.payload.buttonId];
      if (!button || button.type !== 'button') return state;
      return runRoutine(state, (button as ButtonWidget).routine, ctx, (s, a) =>
        applyAction(s, a, ctx),
      );
    }

    default:
      return state;
  }
}
