/**
 * Hidden Zone & Fog-of-War Domain Logic [ID: GAME-TABLETOP-HIDDEN-ZONE-LOGIC]
 */
import type { TabletopWidget, HiddenZone, TabletopGameDefinition } from './types';

export const MIN_ZONE_SIZE = 80;

export type ZoneRect = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };
type Point = { x: number; y: number };

/** A widget is locked when pinned or explicitly not movable. */
export function isWidgetLocked(widget: Pick<TabletopWidget, 'pinned' | 'movable'>): boolean {
  return !!widget.pinned || widget.movable === false;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** The area two rectangles share; 0 when they only touch. */
export function overlapArea(a: ZoneRect, b: ZoneRect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}

/** Where a zone lies after a move by (dx, dy), clamped to the table. */
export function movedZonePlace(table: Size, zone: ZoneRect, dx: number, dy: number): Point {
  return {
    x: clamp(zone.x + dx, 0, Math.max(0, table.width - zone.width)),
    y: clamp(zone.y + dy, 0, Math.max(0, table.height - zone.height)),
  };
}

export interface ZoneMoveResult {
  zone: Pick<HiddenZone, 'x' | 'y'>;
  widgets: Record<string, { x: number; y: number }>;
}

/**
 * Moves a zone by (dx, dy), clamped to the table, together with contained unlocked widgets.
 * What another zone hides from the zone's owner stays where it lies (#2490): so a player can always
 * take the own zone away from under or over another one, and never carries off what is covered.
 * Returns null when the zone is unknown or nothing would move.
 */
export function moveZoneWithContents(
  game: Pick<TabletopGameDefinition, 'table' | 'widgets' | 'hiddenZones'>,
  zoneId: string,
  dx: number,
  dy: number,
): ZoneMoveResult | null {
  const zone = game.hiddenZones?.[zoneId];
  if (!zone) return null;
  const { x, y } = movedZonePlace(game.table, zone, dx, dy);
  const ex = x - zone.x;
  const ey = y - zone.y;
  if (ex === 0 && ey === 0) return null;
  const { ownerSeat } = zone;
  const staysCovered = (w: TabletopWidget) =>
    ownerSeat !== undefined && isWidgetHiddenForViewer(w, game.hiddenZones, ownerSeat);
  const widgets: ZoneMoveResult['widgets'] = {};
  for (const w of Object.values(game.widgets)) {
    if (isWidgetLocked(w) || !isWidgetInsideZone(w, zone) || staysCovered(w)) continue;
    widgets[w.id] = { x: w.x + ex, y: w.y + ey };
  }
  return { zone: { x, y }, widgets };
}

/** Clamps a requested zone rectangle to the minimum size and the table bounds. */
export function resizeZone(table: { width: number; height: number }, rect: ZoneRect): ZoneRect {
  const width = clamp(rect.width, MIN_ZONE_SIZE, Math.max(MIN_ZONE_SIZE, table.width));
  const height = clamp(rect.height, MIN_ZONE_SIZE, Math.max(MIN_ZONE_SIZE, table.height));
  return {
    width,
    height,
    x: clamp(rect.x, 0, Math.max(0, table.width - width)),
    y: clamp(rect.y, 0, Math.max(0, table.height - height)),
  };
}

/** The zone drawn by dragging from `from` to `to`, in any direction: the pressed corner stays. */
export function zoneRectBetween(table: Size, from: Point, to: Point): ZoneRect {
  const ax = clamp(Math.round(from.x), 0, table.width);
  const ay = clamp(Math.round(from.y), 0, table.height);
  const width = Math.max(MIN_ZONE_SIZE, Math.abs(clamp(Math.round(to.x), 0, table.width) - ax));
  const height = Math.max(MIN_ZONE_SIZE, Math.abs(clamp(Math.round(to.y), 0, table.height) - ay));
  return resizeZone(table, {
    x: to.x < from.x ? ax - width : ax,
    y: to.y < from.y ? ay - height : ay,
    width,
    height,
  });
}

/** A zone of the default size around a tapped point. */
export function zoneRectAround(table: Size, center: Point): ZoneRect {
  const size = {
    width: Math.min(500, Math.round(table.width * 0.3)),
    height: Math.min(350, Math.round(table.height * 0.3)),
  };
  return resizeZone(table, {
    x: Math.round(center.x - size.width / 2),
    y: Math.round(center.y - size.height / 2),
    ...size,
  });
}

export interface ZoneEditor {
  /** Seat of this device (0-based like `ownerSeat`). */
  seat?: number;
  /** This device holds the table (host or local play) and is not a spectator. */
  ownsTable: boolean;
  editMode: boolean;
  /** The shared big screen shows no grips while playing. */
  isTvMode: boolean;
}

/**
 * Who may move and resize a zone. While playing: a seat its own zones, the table's device also
 * zones without an owner. In edit mode the table's device edits every zone, like every widget.
 */
export function canEditZone(zone: Pick<HiddenZone, 'ownerSeat'>, editor: ZoneEditor): boolean {
  if (editor.editMode && editor.ownsTable) return true;
  if (editor.isTvMode) return false;
  return zone.ownerSeat === undefined ? editor.ownsTable : zone.ownerSeat === editor.seat;
}

/**
 * Checks whether a widget's center point lies within a hidden zone.
 */
export function isWidgetInsideZone(
  widget: { x: number; y: number; width: number; height: number },
  zone: HiddenZone,
): boolean {
  const cx = widget.x + widget.width / 2;
  const cy = widget.y + widget.height / 2;
  return cx >= zone.x && cx <= zone.x + zone.width && cy >= zone.y && cy <= zone.y + zone.height;
}

/**
 * Returns all active hidden zones containing the given widget.
 */
export function findZonesContainingWidget(
  widget: { x: number; y: number; width: number; height: number },
  zones: Record<string, HiddenZone> | undefined,
): HiddenZone[] {
  if (!zones) return [];
  return Object.values(zones).filter((zone) => isWidgetInsideZone(widget, zone));
}

/**
 * Determines whether a widget should be obscured for a specific viewer seat.
 *
 * Rules:
 * 1. Widgets with `showAlways: true` are NEVER obscured.
 * 2. Pinned board-sized tokens (the game board) are NEVER obscured.
 * 3. A zone that is `revealed: true` does not obscure anything.
 * 4. The zone owner (`viewerSeatIndex === zone.ownerSeat`) can see through the zone.
 * 5. Otherwise, if the widget is inside any active non-revealed zone, it is obscured.
 */
export function isWidgetHiddenForViewer(
  widget: TabletopWidget,
  zones: Record<string, HiddenZone> | undefined,
  viewerSeatIndex?: number,
): boolean {
  if (widget.showAlways) return false;
  // Board widget is never hidden
  if (widget.pinned && (widget.width >= 500 || widget.height >= 500)) return false;
  if (!zones || Object.keys(zones).length === 0) return false;

  for (const zone of Object.values(zones)) {
    if (zone.revealed) continue;
    // Owner can see through their own zone
    if (
      zone.ownerSeat !== undefined &&
      viewerSeatIndex !== undefined &&
      zone.ownerSeat === viewerSeatIndex
    ) {
      continue;
    }
    if (isWidgetInsideZone(widget, zone)) {
      return true;
    }
  }

  return false;
}

/**
 * Ids of all widgets obscured for the viewer seat (see `isWidgetHiddenForViewer`).
 * Returns an empty set when no non-revealed zone exists.
 */
export function getHiddenWidgetIds(
  game: Pick<TabletopGameDefinition, 'widgets' | 'hiddenZones'>,
  viewerSeatIndex?: number,
): Set<string> {
  const ids = new Set<string>();
  if (!game.hiddenZones) return ids;
  for (const w of Object.values(game.widgets)) {
    if (isWidgetHiddenForViewer(w, game.hiddenZones, viewerSeatIndex)) ids.add(w.id);
  }
  return ids;
}

/** A new, not yet revealed zone; without a label it is named in the viewer's language. */
export function createHiddenZone(
  id: string,
  rect: ZoneRect,
  options?: Pick<HiddenZone, 'ownerSeat' | 'color' | 'label'>,
): HiddenZone {
  return {
    id,
    ...rect,
    color: options?.color || '#212121',
    ownerSeat: options?.ownerSeat,
    revealed: false,
    label: options?.label,
  };
}
