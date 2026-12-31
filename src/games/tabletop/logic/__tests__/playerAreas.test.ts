import { describe, it, expect } from 'vitest';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import type { HiddenZone, TabletopGameDefinition, TabletopWidget } from '../types';
import {
  AREA_GAP,
  AREA_HEIGHT,
  applyPlayerAreas,
  areaOverview,
  areaTargets,
  areaDropPosition,
  movableToArea,
  playerAreaId,
  piecesUncoveredBy,
  playerAreaRect,
  sanitizePlayerAreas,
  seatsMissingAreas,
  seatZones,
  widgetsInZone,
} from '../playerAreas';
import { authorizeSeatIntent, isHostOnlyAction } from '../intentAuthorization';
import { validateAndSanitizeGame } from '../gameValidator';
import { getHiddenWidgetIds, isWidgetInsideZone } from '../hiddenZoneLogic';
import { zoneAudience } from '../hiddenZoneRedaction';
import { myAreaFocus } from '../myArea';

const w = (id: string, extra: Record<string, unknown>) =>
  ({ id, x: 0, y: 0, width: 60, height: 90, zIndex: 1, ...extra }) as unknown as TabletopWidget;

const base = (widgets: Record<string, TabletopWidget> = {}) =>
  ({
    table: { width: 1600, height: 1000 },
    widgets,
    hiddenZones: undefined,
  }) as Pick<TabletopGameDefinition, 'table' | 'widgets' | 'hiddenZones' | 'playerAreas'>;

const anna = { seat: 0, name: 'Anna', color: '#e53935' };
const ben = { seat: 1, name: 'Ben' };

describe('playerAreas (#928)', () => {
  it('one area each: hidden, owned by the seat, below the table, which grows', () => {
    const game = applyPlayerAreas(base(), 'one', [anna, ben]);
    const a = game.hiddenZones?.[playerAreaId(0, 'private')] as HiddenZone;
    expect(a).toMatchObject({
      ownerSeat: 0,
      revealed: false,
      label: 'Anna',
      playerArea: 'private',
    });
    expect(a.y).toBe(1000 + AREA_GAP);
    expect(game.hiddenZones?.[playerAreaId(1, 'private')]?.ownerSeat).toBe(1);
    expect(game.table.height).toBe(1000 + 2 * AREA_GAP + AREA_HEIGHT);
    expect(game.playerAreas).toEqual({ mode: 'one', top: 1000 });
  });

  it('two areas each: one everyone sees, one only the player sees, side by side', () => {
    const game = applyPlayerAreas(base(), 'two', [anna]);
    const pub = game.hiddenZones?.[playerAreaId(0, 'public')] as HiddenZone;
    const priv = game.hiddenZones?.[playerAreaId(0, 'private')] as HiddenZone;
    expect(pub.revealed).toBe(true);
    expect(priv.revealed).toBe(false);
    expect(priv.y).toBe(pub.y);
    expect(pub.x).toBeGreaterThanOrEqual(priv.x + priv.width);
  });

  it('is idempotent and keeps a seat in place while others join', () => {
    const once = applyPlayerAreas(base(), 'one', [anna]);
    expect(applyPlayerAreas(once, 'one', [anna])).toBe(once);
    const joined = applyPlayerAreas(once, 'one', [anna, ben]);
    expect(joined.hiddenZones?.[playerAreaId(0, 'private')]).toBe(
      once.hiddenZones?.[playerAreaId(0, 'private')],
    );
    expect(seatsMissingAreas(once, [anna, ben])).toBe(true);
    expect(seatsMissingAreas(joined, [anna, ben])).toBe(false);
  });

  it('keeps the owner’s choice and takes a new name', () => {
    const game = applyPlayerAreas(base(), 'one', [anna]);
    const id = playerAreaId(0, 'private');
    const shown = { ...game, hiddenZones: { [id]: { ...game.hiddenZones![id], revealed: true } } };
    const renamed = applyPlayerAreas(shown, 'one', [{ ...anna, name: 'Annika' }]);
    expect(renamed.hiddenZones?.[id]).toMatchObject({ revealed: true, label: 'Annika' });
  });

  it('a new area goes below a zone that a player moved onto its place (#2484)', () => {
    const once = applyPlayerAreas(base(), 'one', [anna]);
    const own = once.hiddenZones?.[playerAreaId(0, 'private')] as HiddenZone;
    const place = playerAreaRect(1600, 1000, 1, 'private');
    const moved = { ...once, hiddenZones: { [own.id]: { ...own, x: place.x - 50 } } };
    const joined = applyPlayerAreas(moved, 'one', [anna, ben]);
    const added = joined.hiddenZones?.[playerAreaId(1, 'private')] as HiddenZone;
    expect(added).toMatchObject({ x: place.x, y: place.y + AREA_HEIGHT + AREA_GAP });
    expect(joined.table.height).toBe(added.y + AREA_HEIGHT + AREA_GAP);
    expect(applyPlayerAreas(joined, 'one', [anna, ben])).toBe(joined);
  });

  it('a seat that left keeps its area', () => {
    const game = applyPlayerAreas(base(), 'one', [anna, ben]);
    expect(applyPlayerAreas(game, 'one', [anna]).hiddenZones?.[playerAreaId(1, 'private')]).toBe(
      game.hiddenZones?.[playerAreaId(1, 'private')],
    );
  });

  it('a new mode moves no area, so no piece lands in another player’s area', () => {
    // 1200 wide: one area each fits three seats a row, two areas each only one seat a row.
    const seats = [anna, ben, { seat: 2, name: 'Cem' }];
    const one = applyPlayerAreas({ ...base(), table: { width: 1200, height: 800 } }, 'one', seats);
    const inArea = (seat: number) => {
      const z = one.hiddenZones![playerAreaId(seat, 'private')];
      return w(`c${seat}`, { type: 'card', x: z.x + 100, y: z.y + 50 });
    };
    const widgets = { c0: inArea(0), c1: inArea(1), c2: inArea(2) };
    const two = applyPlayerAreas({ ...one, widgets }, 'two', seats);
    expect(two.widgets).toBe(widgets);
    for (const seat of [0, 1, 2]) {
      const id = playerAreaId(seat, 'private');
      expect(two.hiddenZones![id]).toBe(one.hiddenZones![id]);
      expect(widgetsInZone(widgets, two.hiddenZones![id]).map((p) => p.id)).toEqual([`c${seat}`]);
      const pub = two.hiddenZones![playerAreaId(seat, 'public')];
      expect(widgetsInZone(widgets, pub)).toEqual([]);
      for (const other of Object.values(two.hiddenZones!)) {
        if (other !== pub)
          expect(isWidgetInsideZone(w('m', { x: pub.x, y: pub.y }), other)).toBe(false);
      }
    }
  });

  it('counts the hidden pieces a mode change would show to everyone', () => {
    const two = applyPlayerAreas(base(), 'two', [anna]);
    const priv = two.hiddenZones![playerAreaId(0, 'private')];
    const pub = two.hiddenZones![playerAreaId(0, 'public')];
    const widgets = {
      s: w('s', { type: 'card', x: priv.x + 10, y: priv.y + 10 }),
      o: w('o', { type: 'card', x: pub.x + 10, y: pub.y + 10 }),
    };
    const game = { ...two, widgets };
    expect(piecesUncoveredBy(game, 'one')).toBe(0);
    expect(piecesUncoveredBy(game, 'off')).toBe(1);
    const hiddenPub = { ...pub, revealed: false };
    expect(
      piecesUncoveredBy(
        { ...game, hiddenZones: { ...two.hiddenZones, [pub.id]: hiddenPub } },
        'one',
      ),
    ).toBe(1);
  });

  it('back to one area removes the public one; its pieces stay in plain sight', () => {
    const two = applyPlayerAreas(base(), 'two', [anna]);
    const one = applyPlayerAreas(two, 'one', [anna]);
    expect(one.hiddenZones?.[playerAreaId(0, 'public')]).toBeUndefined();
    expect(one.hiddenZones?.[playerAreaId(0, 'private')]).toBeDefined();
  });

  it('off removes only the player areas and gives the table its height back', () => {
    const own: HiddenZone = { id: 'cup', x: 0, y: 0, width: 100, height: 100, ownerSeat: 0 };
    const game = applyPlayerAreas({ ...base(), hiddenZones: { cup: own } }, 'one', [anna]);
    const off = applyPlayerAreas(game, 'off', [anna]);
    expect(off.hiddenZones).toEqual({ cup: own });
    expect(off.table.height).toBe(1000);
    expect(applyPlayerAreas(off, 'off', [])).toBe(off);
  });

  it('off keeps the strip while something still lies in it', () => {
    const game = applyPlayerAreas(base(), 'one', [anna]);
    const zone = game.hiddenZones![playerAreaId(0, 'private')];
    const card = w('c', { type: 'card', x: zone.x, y: zone.y });
    const off = applyPlayerAreas({ ...game, widgets: { c: card } }, 'off', []);
    expect(off.table.height).toBe(game.table.height);
    // Turned on again, the areas come back to the same strip.
    expect(applyPlayerAreas(off, 'one', [anna]).hiddenZones?.[zone.id]?.y).toBe(zone.y);
  });

  it('wraps into further rows on a narrow table', () => {
    const r0 = playerAreaRect(900, 500, 0, 'private');
    const r1 = playerAreaRect(900, 500, 1, 'private');
    expect(r1.y).toBe(r0.y + AREA_HEIGHT + AREA_GAP);
    expect(r0.x + 2 * r0.width + AREA_GAP).toBeLessThanOrEqual(900);
  });

  it('hides a private area from others, on screen and on the wire, never from its owner', () => {
    const game = applyPlayerAreas(base(), 'two', [anna, ben]);
    const priv = game.hiddenZones![playerAreaId(0, 'private')];
    const pub = game.hiddenZones![playerAreaId(0, 'public')];
    const secret = w('s', { type: 'card', x: priv.x + 20, y: priv.y + 20 });
    const open = w('o', { type: 'card', x: pub.x + 20, y: pub.y + 20 });
    const g = { ...game, widgets: { s: secret, o: open } };
    expect([...getHiddenWidgetIds(g, 1)]).toEqual(['s']);
    expect(getHiddenWidgetIds(g, 0).size).toBe(0);
    expect(zoneAudience(secret, g.hiddenZones)).toEqual([0]);
    expect(zoneAudience(open, g.hiddenZones)).toBeNull();
  });

  it('"My area" on the phone spans the seat’s areas', () => {
    const game = applyPlayerAreas(base(), 'two', [anna]);
    const box = myAreaFocus(game, 0)?.box;
    expect(box?.y).toBe(1000 + AREA_GAP);
    expect(seatZones(game.hiddenZones, 0)).toHaveLength(2);
    expect(seatZones(game.hiddenZones, 1)).toHaveLength(0);
  });

  it('a moved-in piece lands in the area, the next one beside it', () => {
    const zone: HiddenZone = { id: 'z', x: 100, y: 1000, width: 400, height: 300 };
    const card = w('c', { type: 'card' });
    const first = areaDropPosition(zone, card, {});
    expect(widgetsInZone({ c: { ...card, ...first } }, zone)).toHaveLength(1);
    const second = areaDropPosition(zone, w('d', { type: 'card' }), { c: { ...card, ...first } });
    expect(second.x).toBeGreaterThan(first.x);
  });

  it('the host’s list shows a shown area’s pieces and only counts a hidden one’s', () => {
    const game = applyPlayerAreas(base(), 'two', [anna]);
    const priv = game.hiddenZones![playerAreaId(0, 'private')];
    const pub = game.hiddenZones![playerAreaId(0, 'public')];
    const inside = (z: HiddenZone, extra: Record<string, unknown>) =>
      w(String(extra.id), { type: 'card', x: z.x + 10, y: z.y + 10, ...extra });
    const widgets = {
      a: inside(pub, { id: 'a', faceUp: true, frontContent: { type: 'text', value: 'Ace' } }),
      b: inside(priv, { id: 'b', label: 'Secret king' }),
    };
    const [seat] = areaOverview({ ...game, widgets });
    expect(seat.seat).toBe(0);
    const byKind = Object.fromEntries(seat.areas.map((a) => [a.zone.playerArea, a]));
    expect(byKind.public).toMatchObject({ shown: true, count: 1, names: ['Ace'] });
    expect(byKind.private).toMatchObject({ shown: false, count: 1, names: [] });
  });

  it('a seat sees its own zones as targets, the host every player area', () => {
    const game = applyPlayerAreas(base(), 'one', [anna, ben]);
    expect(areaTargets(game.hiddenZones, 0, false).map((z) => z.ownerSeat)).toEqual([0]);
    expect(areaTargets(game.hiddenZones, undefined, true).map((z) => z.ownerSeat)).toEqual([0, 1]);
    expect(areaTargets(game.hiddenZones, undefined, false)).toEqual([]);
  });

  it('only loose, unlocked pieces can be moved into an area', () => {
    expect(movableToArea(w('c', { type: 'card' }))).toBe(true);
    expect(movableToArea(w('d', { type: 'deck' }))).toBe(true);
    expect(movableToArea(w('h', { type: 'holder' }))).toBe(false);
    expect(movableToArea(w('s', { type: 'seat' }))).toBe(false);
    expect(movableToArea(w('b', { type: 'token', pinned: true }))).toBe(false);
  });

  it('SET_PLAYER_AREAS is the host’s: applied by the reducer, never from a phone', () => {
    const action: TabletopAction = {
      type: 'SET_PLAYER_AREAS',
      payload: { mode: 'one', seats: [anna] },
    };
    expect(isHostOnlyAction(action)).toBe(true);
    expect(authorizeSeatIntent(action, { spectator: false, seat: 0 }, base())).toBe(false);
    const state = { game: { ...base(), id: 'g', name: 'g' }, flyingCards: [] };
    const next = tabletopReducer(state as unknown as TabletopGameState, action);
    expect(next.game.hiddenZones?.[playerAreaId(0, 'private')]?.label).toBe('Anna');
  });

  it('a save keeps the setting and the areas', () => {
    const game = applyPlayerAreas(base(), 'one', [anna]);
    const saved = validateAndSanitizeGame({ id: 'g', name: 'g', ...game });
    expect(saved.playerAreas).toEqual({ mode: 'one', top: 1000 });
    expect(saved.hiddenZones?.[playerAreaId(0, 'private')]?.playerArea).toBe('private');
    expect(sanitizePlayerAreas({ mode: 'many', top: 3 })).toBeUndefined();
    expect(sanitizePlayerAreas(null)).toBeUndefined();
  });
});
