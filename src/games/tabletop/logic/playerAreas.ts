/**
 * Player areas: each player's own small table [ID: LOGIC-TABLETOP-PLAYER-AREAS]
 *
 * #928: a player area is a hidden zone the player's seat owns, so it is the same thing as the
 * hidden zones a game brings along (one concept, one implementation): the owner sees into it and
 * decides with the eye button whether everyone else sees it too; the host redacts it on the wire.
 * The host decides per table what players get (`PlayerAreaMode`): nothing beyond the game's own
 * zones, one area each (hidden until its player shows it), or two (one everyone sees, one only
 * the player sees). The areas lie in a strip below the game's table, so they never cover a piece
 * of the game; the table grows by that strip. Every area has a fixed place in it (by seat and
 * kind, whatever the mode), so no area ever moves onto another one's pieces. Where a player has
 * moved or drawn a zone onto that place (#2484), a new area goes below it.
 */
import type { CardWidget, HiddenZone, TabletopGameDefinition, TabletopWidget } from './types';
import { isWidgetInsideZone, isWidgetLocked, overlapArea } from './hiddenZoneLogic';

export type PlayerAreaMode = 'off' | 'one' | 'two';
/** `public`: everyone sees it when it is made; `private`: only its player. */
export type PlayerAreaKind = 'public' | 'private';

declare module './types' {
  interface HiddenZone {
    /** #928: made by the host's "Player areas" setting (and removed with it). */
    playerArea?: PlayerAreaKind;
  }
  interface TabletopGameDefinition {
    /** #928: what the host gave the players; `top` is where the strip of areas starts. */
    playerAreas?: { mode: PlayerAreaMode; top: number };
  }
}

export const PLAYER_AREA_MODES: readonly PlayerAreaMode[] = ['off', 'one', 'two'];
const AREA_WIDTH = 340;
export const AREA_HEIGHT = 260;
export const AREA_GAP = 24;
const MIN_AREA_WIDTH = 160;
/** Moved-in pieces fan out this far, so a second one does not hide the first. */
const CASCADE_STEP = 24;
const CASCADE_STEPS = 6;

/** A seat that gets areas, with the name its areas show. */
export interface AreaSeat {
  seat: number;
  name: string;
  color?: string;
}

type AreaGame = Pick<TabletopGameDefinition, 'table' | 'widgets' | 'hiddenZones' | 'playerAreas'>;

const KINDS: Record<PlayerAreaMode, PlayerAreaKind[]> = {
  off: [],
  one: ['private'],
  two: ['private', 'public'],
};
/** Each seat's cell always has room for both kinds, so a mode change never moves an area. */
const SLOTS: Record<PlayerAreaKind, number> = { private: 0, public: 1 };
const SLOT_COUNT = 2;

const AREA_ID_PREFIX = 'player-area-';
export const playerAreaId = (seat: number, kind: PlayerAreaKind) =>
  `${AREA_ID_PREFIX}${seat}-${kind}`;
/** Ids kept for player areas, made or not. `String`: a phone's message may hold a list as id. */
export const isPlayerAreaId = (id: string): boolean => String(id).startsWith(AREA_ID_PREFIX);

export const isPlayerAreaMode = (v: unknown): v is PlayerAreaMode =>
  PLAYER_AREA_MODES.includes(v as PlayerAreaMode);

/** Keeps a valid setting from a save or an import; anything else is dropped. */
export function sanitizePlayerAreas(raw: unknown): TabletopGameDefinition['playerAreas'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const { mode, top } = raw as { mode?: unknown; top?: unknown };
  return isPlayerAreaMode(mode) && typeof top === 'number' && top > 0 ? { mode, top } : undefined;
}

/**
 * Where an area of `seat` lies: a cell per seat (rows wrap on narrow tables), the private area
 * left, the public one right. The place depends only on the seat and the kind, never on the mode.
 */
export function playerAreaRect(
  tableWidth: number,
  top: number,
  seat: number,
  kind: PlayerAreaKind,
): { x: number; y: number; width: number; height: number } {
  const width = Math.max(
    MIN_AREA_WIDTH,
    Math.min(AREA_WIDTH, Math.floor((tableWidth - AREA_GAP * (SLOT_COUNT + 1)) / SLOT_COUNT)),
  );
  const cell = SLOT_COUNT * width + (SLOT_COUNT - 1) * AREA_GAP;
  const perRow = Math.max(1, Math.floor((tableWidth - AREA_GAP) / (cell + AREA_GAP)));
  const row = Math.floor(seat / perRow);
  const col = seat % perRow;
  return {
    x: AREA_GAP + col * (cell + AREA_GAP) + SLOTS[kind] * (width + AREA_GAP),
    y: top + AREA_GAP + row * (AREA_HEIGHT + AREA_GAP),
    width,
    height: AREA_HEIGHT,
  };
}

/** Whether any widget lies (by its centre) at or below `top`. */
const usesStrip = (widgets: Record<string, TabletopWidget>, top: number) =>
  Object.values(widgets).some((w) => !w.parent && w.y + w.height / 2 >= top);

function withoutStrip(game: AreaGame, top: number, zones: Record<string, HiddenZone>): AreaGame {
  const keepStrip = usesStrip(game.widgets, top) || Object.values(zones).some((z) => z.y >= top);
  const height = keepStrip ? game.table.height : Math.min(game.table.height, top);
  return {
    ...game,
    table: height === game.table.height ? game.table : { ...game.table, height },
    hiddenZones: zones,
    playerAreas: { mode: 'off', top },
  };
}

/**
 * The table with the areas `mode` asks for: missing ones are added at their fixed place below the
 * table (which grows to hold them) or, where a zone lies on it, in the next free row, areas of a kind the mode no longer has are removed (what lay
 * in them stays where it is, now in plain sight: `piecesUncoveredBy`), existing ones keep their
 * place, contents and visibility and take the seat's current name; nothing ever moves, so no
 * piece changes its owner. Seats that left keep their areas. Turning areas off gives the table
 * its old height back unless something still lies in the strip. Returns `game` itself when
 * nothing changes.
 */
export function applyPlayerAreas<G extends AreaGame>(
  game: G,
  mode: PlayerAreaMode,
  seats: readonly AreaSeat[],
): G {
  const top = game.playerAreas?.top ?? game.table.height;
  const kinds = KINDS[mode];
  const zones: Record<string, HiddenZone> = {};
  let changed = false;
  for (const zone of Object.values(game.hiddenZones ?? {})) {
    if (zone.playerArea && !kinds.includes(zone.playerArea)) changed = true;
    else zones[zone.id] = zone;
  }
  if (mode === 'off') {
    if (!changed && game.playerAreas?.mode === 'off') return game;
    return withoutStrip(game, top, zones) as G;
  }
  let bottom = game.table.height;
  for (const { seat, name, color } of seats) {
    for (const kind of kinds) {
      const id = playerAreaId(seat, kind);
      const existing = zones[id];
      if (existing) {
        if (name && existing.label !== name) {
          zones[id] = { ...existing, label: name };
          changed = true;
        }
        continue;
      }
      const rect = playerAreaRect(game.table.width, top, seat, kind);
      while (Object.values(zones).some((z) => overlapArea(z, rect) > 0))
        rect.y += AREA_HEIGHT + AREA_GAP;
      zones[id] = {
        id,
        ...rect,
        color,
        ownerSeat: seat,
        revealed: kind === 'public',
        label: name,
        playerArea: kind,
      };
      bottom = Math.max(bottom, rect.y + rect.height + AREA_GAP);
      changed = true;
    }
  }
  if (!changed && game.playerAreas?.mode === mode && game.playerAreas.top === top) return game;
  return {
    ...game,
    table: bottom === game.table.height ? game.table : { ...game.table, height: bottom },
    hiddenZones: zones,
    playerAreas: { mode, top },
  };
}

/**
 * How many pieces a change to `mode` would show to everyone: those lying in a hidden player area
 * the mode removes. The host confirms such a change first.
 */
export function piecesUncoveredBy(
  game: Pick<TabletopGameDefinition, 'widgets' | 'hiddenZones'>,
  mode: PlayerAreaMode,
): number {
  return Object.values(game.hiddenZones ?? {})
    .filter((z) => z.playerArea && !z.revealed && !KINDS[mode].includes(z.playerArea))
    .reduce((n, z) => n + widgetsInZone(game.widgets, z).length, 0);
}

/** Whether `seats` are missing an area the current mode gives them (the host then adds them). */
export function seatsMissingAreas(game: AreaGame, seats: readonly AreaSeat[]): boolean {
  const kinds = KINDS[game.playerAreas?.mode ?? 'off'];
  return seats.some(({ seat }) =>
    kinds.some((kind) => !game.hiddenZones?.[playerAreaId(seat, kind)]),
  );
}

/** All zones a seat owns: its player areas and the game's own zones of that seat. */
export const seatZones = (zones: Record<string, HiddenZone> | undefined, seat: number) =>
  Object.values(zones ?? {}).filter((z) => z.ownerSeat === seat);

/**
 * Where a piece "moved to" an area goes: the area's centre, each further piece a little to the
 * right and down of the last, so none hides another.
 */
export function areaDropPosition(
  zone: HiddenZone,
  widget: Pick<TabletopWidget, 'id' | 'width' | 'height'>,
  widgets: Record<string, TabletopWidget>,
): { x: number; y: number } {
  const inside = Object.values(widgets).filter(
    (w) => w.id !== widget.id && !w.parent && isWidgetInsideZone(w, zone),
  ).length;
  const step = (inside % CASCADE_STEPS) * CASCADE_STEP;
  const x = zone.x + zone.width / 2 - widget.width / 2 + step;
  const y = zone.y + zone.height / 2 - widget.height / 2 + step;
  return { x: Math.round(x), y: Math.round(y) };
}

/** Pieces that can be put into an area: not a seat, holder, locked or board-sized piece. */
export const movableToArea = (widget: TabletopWidget): boolean =>
  widget.type !== 'seat' && widget.type !== 'holder' && !isWidgetLocked(widget);

/** The widgets lying in a zone (by their centre), loose ones only. */
export const widgetsInZone = (widgets: Record<string, TabletopWidget>, zone: HiddenZone) =>
  Object.values(widgets).filter((w) => !w.parent && isWidgetInsideZone(w, zone));

/** By seat, then as they lie on the table (left to right, top to bottom). */
const bySeatThenPlace = (a: HiddenZone, b: HiddenZone) =>
  (a.ownerSeat ?? -1) - (b.ownerSeat ?? -1) || a.y - b.y || a.x - b.x;

/**
 * Areas a viewer can put a piece into: the zones of its own seat, and for the table's owner (the
 * host) every player's area as well; by seat, then left to right.
 */
export function areaTargets(
  zones: Record<string, HiddenZone> | undefined,
  seat: number | undefined,
  owner: boolean,
): HiddenZone[] {
  return Object.values(zones ?? {})
    .filter((z) => (seat !== undefined && z.ownerSeat === seat) || (owner && z.playerArea))
    .sort(bySeatThenPlace);
}

/** One area in the host's list: what everyone may know about it. */
export interface AreaOverview {
  zone: HiddenZone;
  shown: boolean;
  count: number;
  /** Names of the pieces in a shown area (empty for a hidden one: the list must not tell). */
  names: string[];
}

/** A piece's name for the list: its label, or a face-up card's text. */
function pieceName(w: TabletopWidget): string | null {
  if (w.label) return w.label;
  if (w.type !== 'card') return null;
  const card = w as CardWidget;
  return card.faceUp !== false && card.frontContent?.type === 'text'
    ? card.frontContent.value
    : null;
}

/**
 * The host's list of every seat's areas (#928): each area shown or hidden as its player set it;
 * a hidden one only tells how many pieces lie in it.
 */
export function areaOverview(
  game: Pick<TabletopGameDefinition, 'widgets' | 'hiddenZones'>,
): { seat: number; areas: AreaOverview[] }[] {
  const seats = new Map<number, AreaOverview[]>();
  const owned = Object.values(game.hiddenZones ?? {})
    .filter((z) => z.ownerSeat !== undefined)
    .sort(bySeatThenPlace);
  for (const zone of owned) {
    const pieces = widgetsInZone(game.widgets, zone);
    const shown = Boolean(zone.revealed);
    const names = shown ? pieces.map(pieceName).filter((n): n is string => Boolean(n)) : [];
    const list = seats.get(zone.ownerSeat as number) ?? [];
    list.push({ zone, shown, count: pieces.length, names });
    seats.set(zone.ownerSeat as number, list);
  }
  return [...seats.entries()].map(([seat, areas]) => ({ seat, areas }));
}
