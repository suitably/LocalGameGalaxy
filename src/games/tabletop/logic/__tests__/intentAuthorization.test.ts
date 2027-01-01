import { describe, it, expect } from 'vitest';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import { isWidgetHiddenForViewer } from '../hiddenZoneLogic';
import type { HiddenZone, TabletopGameDefinition, TabletopWidget } from '../types';
import { authorizeSeatIntent, isHostOnlyAction, type IntentSender } from '../intentAuthorization';
import { playerAreaId } from '../playerAreas';
import { acceptIntent } from '../syncProtocol';

const w = (id: string, extra: Record<string, unknown>) =>
  ({ id, x: 0, y: 0, width: 1, height: 1, zIndex: 1, ...extra }) as unknown as TabletopWidget;
const hand = (id: string, seat: number, childIds: string[]) =>
  w(id, { type: 'holder', isHand: true, ownerSeat: seat, childIds });
/** Away from the widgets, which all lie at 0/0. */
const zone = (id: string, ownerSeat?: number): HiddenZone => ({
  id,
  x: 500,
  y: 0,
  width: 10,
  height: 10,
  ownerSeat,
});

const table = { width: 1000, height: 800 };
const game: Pick<TabletopGameDefinition, 'table' | 'widgets' | 'hiddenZones'> = {
  table,
  widgets: {
    deck: w('deck', { type: 'deck', cardIds: ['d1'] }),
    d1: w('d1', { type: 'card' }),
    mine: w('mine', { type: 'card' }),
    theirs: w('theirs', { type: 'card' }),
    table: w('table', { type: 'card' }),
    h0: hand('h0', 0, ['mine']),
    h1: hand('h1', 1, ['theirs']),
    discard: w('discard', { type: 'holder', dropTarget: true, childIds: [] }),
  },
  hiddenZones: { z0: zone('z0', 0), z1: zone('z1', 1), gm: zone('gm') },
};
const seat0: IntentSender = { spectator: false, seat: 0 };
const ok = (action: TabletopAction, sender = seat0) =>
  authorizeSeatIntent(action, sender, game) && acceptIntent(action, sender, game);

describe('intentAuthorization (#685)', () => {
  it('a phone cannot delete widgets or use any other editor action', () => {
    const editor: TabletopAction[] = [
      { type: 'DELETE_WIDGETS', payload: { ids: ['table'] } },
      { type: 'PATCH_WIDGETS', payload: { patches: { h1: { ownerSeat: 0 } } } },
      { type: 'ADD_WIDGET', payload: { widget: w('x', { type: 'card' }) } },
      { type: 'ADD_WIDGETS', payload: { widgets: [w('x', { type: 'card' })] } },
      { type: 'UPDATE_TABLE', payload: { changes: { width: 1 } } },
      { type: 'APPLY_EDIT_DELTA', payload: { widgets: { h1: null } } },
      { type: 'SELECT_SEAT', payload: { seatId: 's' } },
    ];
    for (const action of editor) {
      expect(isHostOnlyAction(action)).toBe(true);
      expect(ok(action)).toBe(false);
    }
  });

  it('a phone cannot take over a hand: no ownerSeat patch, no draw or play from another hand', () => {
    expect(ok({ type: 'PATCH_WIDGETS', payload: { patches: { h1: { ownerSeat: 0 } } } })).toBe(
      false,
    );
    expect(ok({ type: 'DRAW_CARD', payload: { deckId: 'deck', targetHolderId: 'h1' } })).toBe(
      false,
    );
    expect(
      ok({ type: 'PLAY_CARD_FROM_HAND', payload: { cardId: 'theirs', position: { x: 1, y: 1 } } }),
    ).toBe(false);
    for (const action of [
      { type: 'MOVE_WIDGET', payload: { id: 'theirs', x: 1, y: 1 } },
      { type: 'MOVE_WIDGET', payload: { id: 'h1', x: 1, y: 1 } },
      { type: 'FLIP_CARD', payload: { cardId: 'theirs' } },
      { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'theirs', holderId: 'discard' } },
      { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'table', holderId: 'h1' } },
      { type: 'RETURN_CARD_TO_DECK', payload: { cardId: 'theirs', deckId: 'deck' } },
      { type: 'SHUFFLE_DECK', payload: { deckId: 'deck', newCardIds: ['theirs'] } },
      { type: 'ANIMATE_CARD_TO_TABLE', payload: { cardId: 'theirs', targetHolderId: 'discard' } },
    ] as TabletopAction[]) {
      expect(authorizeSeatIntent(action, seat0, game)).toBe(false);
    }
  });

  it('a draw without target lands in the first hand, so it is only allowed when that is the own', () => {
    const draw: TabletopAction = { type: 'DRAW_CARD', payload: { deckId: 'deck' } };
    expect(ok(draw)).toBe(true); // h0 comes first
    expect(ok(draw, { spectator: false, seat: 1 })).toBe(false);
    const toTable: TabletopAction = {
      type: 'DRAW_CARD',
      payload: { deckId: 'deck', position: { x: 1, y: 1 } },
    };
    expect(ok(toTable, { spectator: false, seat: 1 })).toBe(true);
  });

  it('a phone keeps playing within its own seat', () => {
    const allowed: TabletopAction[] = [
      { type: 'DRAW_CARD', payload: { deckId: 'deck', targetHolderId: 'h0' } },
      { type: 'PLAY_CARD_FROM_HAND', payload: { cardId: 'mine', position: { x: 1, y: 1 } } },
      { type: 'MOVE_WIDGET', payload: { id: 'table', x: 1, y: 1 } },
      { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'mine', holderId: 'discard' } },
      { type: 'FLIP_CARD', payload: { cardId: 'mine' } },
      { type: 'ROLL_DIE', payload: { dieId: 'die' } },
      { type: 'UPDATE_COUNTER', payload: { counterId: 'c', delta: 1 } },
    ];
    for (const action of allowed) expect(ok(action)).toBe(true);
    expect(
      authorizeSeatIntent(
        { type: 'ANIMATE_CARD_TO_TABLE', payload: { cardId: 'mine', targetHolderId: 'discard' } },
        seat0,
        game,
      ),
    ).toBe(true);
  });

  it('a phone changes only its own hidden zones and never their owner', () => {
    expect(ok({ type: 'ADD_HIDDEN_ZONE', payload: { zone: { ...zone('n', 0), x: 600 } } })).toBe(
      true,
    );
    expect(ok({ type: 'ADD_HIDDEN_ZONE', payload: { zone: zone('n', 1) } })).toBe(false);
    expect(ok({ type: 'ADD_HIDDEN_ZONE', payload: { zone: zone('n') } })).toBe(false);
    expect(ok({ type: 'TOGGLE_ZONE_REVEAL', payload: { id: 'z0' } })).toBe(true);
    expect(ok({ type: 'TOGGLE_ZONE_REVEAL', payload: { id: 'z1' } })).toBe(false);
    expect(ok({ type: 'REMOVE_HIDDEN_ZONE', payload: { id: 'gm' } })).toBe(false);
    expect(ok({ type: 'MOVE_HIDDEN_ZONE', payload: { id: 'z0', dx: 1, dy: 1 } })).toBe(true);
    expect(
      ok({ type: 'UPDATE_HIDDEN_ZONE', payload: { id: 'z0', changes: { ownerSeat: 1 } } }),
    ).toBe(false);
    expect(ok({ type: 'UPDATE_HIDDEN_ZONE', payload: { id: 'z0', changes: { label: 'x' } } })).toBe(
      true,
    );
  });

  it('a new zone never takes the id of a zone that is there (#2541)', () => {
    for (const id of ['z0', 'z1', 'gm']) {
      const again = { ...zone(id, 0), x: 600 };
      expect(ok({ type: 'ADD_HIDDEN_ZONE', payload: { zone: again } })).toBe(false);
    }
    // `applyPlayerAreas` stores every zone under its `id`, so a renamed one would replace `z1` too.
    const rename = { id: 'z0', changes: { id: 'z1' } };
    expect(ok({ type: 'UPDATE_HIDDEN_ZONE', payload: rename })).toBe(false);
  });

  it('only the host makes player areas: no phone claims one before it exists (#2588)', () => {
    const add = (extra: Partial<HiddenZone>) =>
      ok({ type: 'ADD_HIDDEN_ZONE', payload: { zone: { ...zone('n', 0), x: 600, ...extra } } });
    expect(add({})).toBe(true);
    const ids = [playerAreaId(0, 'private'), playerAreaId(1, 'public')];
    // As a key, a list with one id is that id.
    const asList = [ids[1]] as unknown as string;
    for (const id of [...ids, asList]) expect(add({ id })).toBe(false);
    expect(add({ playerArea: 'private' })).toBe(false);
    for (const playerArea of ['public', undefined] as const) {
      const turned = { id: 'z0', changes: { playerArea } };
      expect(ok({ type: 'UPDATE_HIDDEN_ZONE', payload: turned })).toBe(false);
    }
  });

  it('a device without a seat owns no hand and no zone; spectators change nothing', () => {
    const seatless = { spectator: false, seat: null };
    expect(
      ok({ type: 'DRAW_CARD', payload: { deckId: 'deck', targetHolderId: 'h0' } }, seatless),
    ).toBe(false);
    expect(ok({ type: 'TOGGLE_ZONE_REVEAL', payload: { id: 'z0' } }, seatless)).toBe(false);
    expect(ok({ type: 'MOVE_WIDGET', payload: { id: 'table', x: 1, y: 1 } }, seatless)).toBe(true);
    expect(
      authorizeSeatIntent(
        { type: 'ROLL_DIE', payload: { dieId: 'd' } },
        { spectator: true, seat: 0 },
        game,
      ),
    ).toBe(false);
  });

  it("routines (#694): a phone presses table buttons and its own, not another seat's", () => {
    const withButtons = {
      ...game,
      widgets: {
        ...game.widgets,
        deal: w('deal', { type: 'button', routine: [] }),
        b1: w('b1', { type: 'button', routine: [], ownerSeat: 1 }),
        st: w('st', { type: 'token', states: [{}, {}] }),
      },
    };
    const run = (buttonId: string): TabletopAction => ({
      type: 'RUN_ROUTINE',
      payload: { buttonId, now: 0 },
    });
    expect(authorizeSeatIntent(run('deal'), seat0, withButtons)).toBe(true);
    expect(authorizeSeatIntent(run('b1'), seat0, withButtons)).toBe(false);
    expect(authorizeSeatIntent(run('b1'), { spectator: false, seat: 1 }, withButtons)).toBe(true);
    expect(
      authorizeSeatIntent(
        { type: 'SET_STATE', payload: { widgetId: 'st', index: 1 } },
        seat0,
        withButtons,
      ),
    ).toBe(true);
  });

  it('turns (#694): a phone only passes its own turn on', () => {
    const seats = (turn: number) => ({
      ...game,
      widgets: {
        ...game.widgets,
        s0: w('s0', { type: 'seat', index: 0, color: '', turn: turn === 0 }),
        s1: w('s1', { type: 'seat', index: 1, color: '', turn: turn === 1 }),
      },
    });
    const next: TabletopAction = { type: 'NEXT_TURN', payload: {} };
    expect(authorizeSeatIntent(next, seat0, seats(0))).toBe(true);
    expect(authorizeSeatIntent(next, seat0, seats(1))).toBe(false);
    expect(authorizeSeatIntent({ type: 'NEXT_TURN', payload: { seat: 0 } }, seat0, seats(1))).toBe(
      false,
    );
    expect(authorizeSeatIntent(next, { spectator: false, seat: null }, seats(0))).toBe(false);
  });
});

describe('widgets in a hidden zone (#1726)', () => {
  const at = (id: string, x: number, extra: Record<string, unknown>) =>
    w(id, { x, y: 0, width: 10, height: 10, ...extra });
  const area = (ownerSeat?: number, revealed = false): HiddenZone => ({
    id: 'z',
    x: 100,
    y: 0,
    width: 100,
    height: 100,
    ownerSeat,
    revealed,
  });
  const widgets = {
    c: at('c', 120, { type: 'card' }),
    open: at('open', 0, { type: 'card' }),
    deck: at('deck', 120, { type: 'deck', cardIds: ['d1'] }),
    // The deck was dragged into the zone; its card still has the old coordinates.
    d1: at('d1', 0, { type: 'card', inPile: true }),
    openDeck: at('openDeck', 0, { type: 'deck', cardIds: ['d2'] }),
    d2: at('d2', 120, { type: 'card', inPile: true }),
    tray: at('tray', 120, { type: 'holder', childIds: [] }),
    bag: at('bag', 120, { type: 'bag', itemIds: ['x'] }),
    h0: at('h0', 0, { type: 'holder', isHand: true, ownerSeat: 0, childIds: [] }),
  };
  const may = (
    action: TabletopAction,
    zones: Record<string, HiddenZone>,
    seat: number | null = 0,
  ) =>
    authorizeSeatIntent(action, { spectator: false, seat }, { table, widgets, hiddenZones: zones });
  const taking: TabletopAction[] = [
    { type: 'MOVE_WIDGET', payload: { id: 'c', x: 900, y: 600 } },
    { type: 'MOVE_WIDGETS', payload: { ids: ['open', 'c'], dx: 1, dy: 1 } },
    { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'c', holderId: 'h0' } },
    { type: 'FLIP_CARD', payload: { cardId: 'c' } },
    { type: 'RETURN_CARD_TO_DECK', payload: { cardId: 'c', deckId: 'openDeck' } },
    { type: 'STACK_CARDS', payload: { cardId: 'c', targetId: 'open' } },
    { type: 'DRAW_CARD', payload: { deckId: 'deck', targetHolderId: 'h0' } },
    { type: 'MOVE_WIDGET', payload: { id: 'd1', x: 900, y: 600 } },
    { type: 'DEAL', payload: { deckId: 'deck', perHand: 1 } },
    { type: 'DRAW_FROM_BAG', payload: { bagId: 'bag' } },
  ];

  it('nobody but the owner takes, turns or draws from what the zone hides', () => {
    for (const action of taking) {
      expect(may(action, { z: area(1) })).toBe(false);
      expect(may(action, { z: area() })).toBe(false);
      expect(may(action, { z: area(1) }, null)).toBe(false);
    }
  });

  it('the owner may, and everybody once the zone is revealed', () => {
    for (const action of taking) {
      expect(may(action, { z: area(0) })).toBe(true);
      expect(may(action, { z: area(1, true) })).toBe(true);
    }
  });

  it('pieces outside stay free, also a card whose deck left the zone, and may be dropped into it', () => {
    const allowed: TabletopAction[] = [
      { type: 'MOVE_WIDGET', payload: { id: 'open', x: 120, y: 0 } },
      { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'open', holderId: 'tray' } },
      { type: 'DRAW_CARD', payload: { deckId: 'openDeck', cardId: 'd2', targetHolderId: 'h0' } },
    ];
    for (const action of allowed) expect(may(action, { z: area(1) })).toBe(true);
  });

  it('an own zone laid over it cannot carry the pieces away', () => {
    const mine = { ...area(0), id: 'mine', x: 110 };
    const zones = { z: area(1), mine };
    const move = (id: string): TabletopAction => ({
      type: 'MOVE_HIDDEN_ZONE',
      payload: { id, dx: 300, dy: 0 },
    });
    // #2490: both may take their zone away; what the other zone covers stays where it lies.
    for (const [seat, id] of [
      [0, 'mine'],
      [1, 'z'],
    ] as const) {
      expect(may(move(id), zones, seat)).toBe(true);
      const start = { game: { table, widgets, hiddenZones: zones }, flyingCards: [] };
      const after = tabletopReducer(start as unknown as TabletopGameState, move(id)).game;
      expect(after.hiddenZones![id].x).toBe(zones[id].x + 300);
      expect(after.widgets.c).toEqual(widgets.c);
      expect(isWidgetHiddenForViewer(after.widgets.c, after.hiddenZones, seat)).toBe(true);
    }
  });

  it('no zone is drawn, moved, enlarged or patched onto the zone of another player (#2490)', () => {
    const mine = { ...area(0), id: 'mine', x: 300 };
    const onto: TabletopAction[] = [
      { type: 'ADD_HIDDEN_ZONE', payload: { zone: { ...mine, id: 'n', x: 150 } } },
      { type: 'MOVE_HIDDEN_ZONE', payload: { id: 'mine', dx: -150, dy: 0 } },
      {
        type: 'RESIZE_HIDDEN_ZONE',
        payload: { id: 'mine', x: 190, y: 0, width: 210, height: 100 },
      },
      { type: 'UPDATE_HIDDEN_ZONE', payload: { id: 'mine', changes: { x: 150 } } },
    ];
    for (const action of onto) {
      expect(may(action, { z: area(1), mine })).toBe(false);
      expect(may(action, { z: area(), mine })).toBe(false);
      expect(may(action, { z: { ...area(0), id: 'z' }, mine })).toBe(true);
    }
  });
});
