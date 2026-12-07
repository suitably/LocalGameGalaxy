/**
 * Player areas: each player's own small table [ID: LOGIC-TABLETOP-PLAYER-AREAS]
 *
 * #928: a player area is a hidden zone the player's seat owns, so it is the same thing as the
 * hidden zones a game brings along (one concept, one implementation): the owner sees into it and
 * decides with the eye button whether everyone else sees it too; the host redacts it on the wire.
 * The host decides per table what players get (`PlayerAreaMode`): nothing beyond the game's own
 * zones, one area each (hidden until its player shows it), or two (one everyone sees, one only
 * the player sees). The areas lie in a strip below the game's table, so they never cover a piece
 * of the game; the table grows by that strip. Seats keep their place in it while others join.
 */
import type { CardWidget, HiddenZone, TabletopGameDefinition, TabletopWidget } from './types';
import { isWidgetInsideZone, isWidgetLocked } from './hiddenZoneLogic';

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
  two: ['public', 'private'],
};

export const playerAreaId = (seat: number, kind: PlayerAreaKind) => `player-area-${seat}-${kind}`;

export const isPlayerAreaMode = (v: unknown): v is PlayerAreaMode =>
  PLAYER_AREA_MODES.includes(v as PlayerAreaMode);

/** Keeps a valid setting from a save or an import; anything else is dropped. */
export function sanitizePlayerAreas(raw: unknown): TabletopGameDefinition['playerAreas'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const { mode, top } = raw as { mode?: unknown; top?: unknown };
  return isPlayerAreaMode(mode) && typeof top === 'number' && top > 0 ? { mode, top } : undefined;
}

/** Where the areas of `seat` lie: one row per seat group, the seat's areas side by side. */
export function playerAreaRect(
  tableWidth: number,
  top: number,
  seat: number,
  kindIndex: number,
  kinds: number,
): { x: number; y: number; width: number; height: number } {
  const width = Math.max(
    MIN_AREA_WIDTH,
    Math.min(AREA_WIDTH, Math.floor((tableWidth - AREA_GAP * (kinds + 1)) / kinds)),
  );
  const cell = kinds * width + (kinds - 1) * AREA_GAP;
  const perRow = Math.max(1, Math.floor((tableWidth - AREA_GAP) / (cell + AREA_GAP)));
  const row = Math.floor(seat / perRow);
  const col = seat % perRow;
  return {
    x: AREA_GAP + col * (cell + AREA_GAP) + kindIndex * (width + AREA_GAP),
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

/** Moves an area to `rect`, and the loose, unlocked pieces lying in it along with it. */
function moveArea(
  widgets: Record<string, TabletopWidget>,
  zone: HiddenZone,
  rect: Pick<HiddenZone, 'x' | 'y' | 'width' | 'height'>,
): Record<string, TabletopWidget> {
  const dx = rect.x - zone.x;
  const dy = rect.y - zone.y;
  if (dx === 0 && dy === 0) return widgets;
  const moved = { ...widgets };
  for (const w of widgetsInZone(widgets, zone)) {
    if (!isWidgetLocked(w)) moved[w.id] = { ...w, x: w.x + dx, y: w.y + dy };
  }
  return moved;
}

/**
 * The table with the areas `mode` asks for: missing ones are added below the table (which grows
 * to hold them), areas of a kind the mode no longer has are removed (what lay in them stays where
 * it is, now in plain sight), existing ones keep their contents and visibility and take the
 * seat's current name. A changed mode lays the areas out anew (their pieces move along); else
 * they stay where their owners put them. Turning areas off gives the table its old height back
 * unless something still lies in the strip. Returns `game` itself when nothing changes.
 */
export function applyPlayerAreas<G extends AreaGame>(
  game: G,
  mode: PlayerAreaMode,
  seats: readonly AreaSeat[],
): G {
  const top = game.playerAreas?.top ?? game.table.height;
  const kinds = KINDS[mode];
  const relayout = (game.playerAreas?.mode ?? 'off') !== mode;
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
  let widgets = game.widgets;
  let bottom = game.table.height;
  const owners = new Map<number, AreaSeat>(seats.map((s) => [s.seat, s]));
  for (const zone of Object.values(zones)) {
    // Seats that left keep their areas; a new layout still places them.
    if (zone.playerArea && zone.ownerSeat !== undefined && !owners.has(zone.ownerSeat)) {
      owners.set(zone.ownerSeat, {
        seat: zone.ownerSeat,
        name: zone.label ?? '',
        color: zone.color,
      });
    }
  }
  for (const { seat, name, color } of owners.values()) {
    kinds.forEach((kind, i) => {
      const id = playerAreaId(seat, kind);
      const existing = zones[id];
      const rect = playerAreaRect(game.table.width, top, seat, i, kinds.length);
      if (existing && !relayout) {
        if (existing.label !== name && name) {
          zones[id] = { ...existing, label: name };
          changed = true;
        }
        return;
      }
      if (existing) widgets = moveArea(widgets, existing, rect);
      zones[id] = existing
        ? { ...existing, ...rect, label: name || existing.label }
        : {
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
    });
  }
  if (!changed && game.playerAreas?.mode === mode && game.playerAreas.top === top) return game;
  return {
    ...game,
    widgets,
    table: bottom === game.table.height ? game.table : { ...game.table, height: bottom },
    hiddenZones: zones,
    playerAreas: { mode, top },
  };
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
