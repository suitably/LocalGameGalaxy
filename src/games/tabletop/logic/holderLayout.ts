/**
 * Where a holder puts its children [ID: LOGIC-TABLETOP-HOLDER-LAYOUT]
 *
 * Pure position math for hand, stack, fan and grid holders; `applyLayout` writes the result
 * into a widget map. The reducer decides who is in which holder, this module only where.
 */
import { calculateHandLayout } from './handLayout';
import { isHandHolder } from './handHolder';
import type { CardWidget, HolderWidget, TabletopWidget } from './types';

const DEFAULT_CHILD_WIDTH = 80;
const DEFAULT_CHILD_HEIGHT = 120;
/** Diagonal offset per card in a `stack` holder. */
export const STACK_OFFSET = 2;
const FAN_CARD_WIDTH = 80;
export const FAN_PADDING = 16;
const FAN_MIN_SPREAD = 36;
const FAN_MIN_TOP = 4;
/** Space between two cards of a `grid` holder. */
const GRID_GAP = 4;
/** Children are drawn this far above their holder. */
export const CHILD_Z_OFFSET = 10;

interface ChildPosition {
  x: number;
  y: number;
  zIndex: number;
  stackCount?: number;
}

export type HolderLayout = Record<string, ChildPosition>;

/** Hand positions for `childIds` (only cards are placed). */
export function layoutHand(
  holder: HolderWidget,
  childIds: string[],
  widgets: Record<string, TabletopWidget>,
): HolderLayout {
  const cards = childIds.map((id) => widgets[id] as CardWidget).filter(Boolean);
  const layout = calculateHandLayout(holder, cards);
  return Object.fromEntries(
    Object.entries(layout)
      .filter(([id]) => widgets[id]?.type === 'card')
      .map(([id, pos]) => [id, { ...pos, stackCount: pos.stackCount }]),
  );
}

function fanPositions(holder: HolderWidget, widgets: Record<string, TabletopWidget>) {
  const total = holder.childIds.length;
  const maxSpread = FAN_CARD_WIDTH + FAN_PADDING;
  const availableWidth = Math.max(0, holder.width - FAN_CARD_WIDTH - 2 * FAN_PADDING);
  const spread =
    total > 1
      ? Math.min(maxSpread, Math.max(FAN_MIN_SPREAD, availableWidth / (total - 1)))
      : maxSpread;
  const y = holder.y + Math.max(FAN_MIN_TOP, (holder.height - DEFAULT_CHILD_HEIGHT) / 2);
  const layout: HolderLayout = {};
  holder.childIds.forEach((id, idx) => {
    if (!widgets[id]) return;
    layout[id] = {
      x: holder.x + FAN_PADDING + idx * spread,
      y,
      zIndex: holder.zIndex + CHILD_Z_OFFSET + idx,
    };
  });
  return layout;
}

/** Distance between the starts of two rows (or columns) and the free space before the first. */
function gridTrack(size: number, childSize: number, used: number) {
  const pitch = childSize + GRID_GAP;
  const fits = Math.max(1, Math.floor((size + GRID_GAP) / pitch));
  if (used <= fits) {
    return { fits, pitch, start: Math.max(0, Math.round((size - fits * pitch + GRID_GAP) / 2)) };
  }
  // More than fit: closer together over the whole size, so the last one still ends inside.
  return { fits, pitch: Math.max(0, size - childSize) / (used - 1), start: 0 };
}

/**
 * As many columns as fit, filled row by row; the cells are as large as the largest child.
 * Rows may overlap, so each child is drawn above the one before it.
 */
function gridPositions(holder: HolderWidget, widgets: Record<string, TabletopWidget>) {
  const children = holder.childIds.map((id) => widgets[id]).filter(Boolean);
  const widthOf = (w: TabletopWidget) => w.width || DEFAULT_CHILD_WIDTH;
  const heightOf = (w: TabletopWidget) => w.height || DEFAULT_CHILD_HEIGHT;
  const cellW = Math.max(...children.map(widthOf));
  const cellH = Math.max(...children.map(heightOf));
  const cols = gridTrack(holder.width, cellW, 1);
  const rows = gridTrack(holder.height, cellH, Math.ceil(children.length / cols.fits));
  const layout: HolderLayout = {};
  let zIndex = holder.zIndex + CHILD_Z_OFFSET - 1;
  children.forEach((child, idx) => {
    const col = idx % cols.fits;
    const row = Math.floor(idx / cols.fits);
    zIndex = Math.max(child.zIndex ?? 0, zIndex + 1);
    layout[child.id] = {
      x: holder.x + cols.start + col * cols.pitch + Math.floor((cellW - widthOf(child)) / 2),
      y:
        holder.y +
        rows.start +
        Math.floor(row * rows.pitch) +
        Math.floor((cellH - heightOf(child)) / 2),
      zIndex,
    };
  });
  return layout;
}

/**
 * Positions after `snappedId` joined `holder` (which already lists it). Hands, fans and grids
 * re-lay all children; a stack places only the snapped widget. A holder without a
 * known layout (e.g. a game board) keeps the widget where it was dropped, inside the holder.
 */
export function layoutHolderChildren(
  holder: HolderWidget,
  widgets: Record<string, TabletopWidget>,
  snappedId: string,
): HolderLayout {
  if (isHandHolder(holder)) return layoutHand(holder, holder.childIds, widgets);
  if (holder.layout === 'fan') return fanPositions(holder, widgets);
  if (holder.layout === 'grid') return gridPositions(holder, widgets);

  const child = widgets[snappedId];
  const index = holder.childIds.indexOf(snappedId);
  const childW = child?.width || DEFAULT_CHILD_WIDTH;
  const childH = child?.height || DEFAULT_CHILD_HEIGHT;
  const zIndex = Math.max(child?.zIndex ?? 0, holder.zIndex + CHILD_Z_OFFSET);
  if (holder.layout !== 'stack') {
    const clamp = (v: number, min: number, size: number, own: number) =>
      Math.min(Math.max(v, min), min + Math.max(0, size - own));
    return {
      [snappedId]: {
        x: clamp(child?.x ?? holder.x, holder.x, holder.width, childW),
        y: clamp(child?.y ?? holder.y, holder.y, holder.height, childH),
        zIndex,
      },
    };
  }
  const offset = index * STACK_OFFSET;
  const x = holder.x + Math.max(0, Math.round((holder.width - childW) / 2)) + offset;
  const y = holder.y + Math.max(0, Math.round((holder.height - childH) / 2)) + offset;
  return { [snappedId]: { x, y, zIndex } };
}

/** Writes `layout` into `widgets` (mutates the map, not the widgets); `parent` is set when given. */
export function applyLayout(
  widgets: Record<string, TabletopWidget>,
  layout: HolderLayout,
  parent?: string,
): void {
  for (const [id, pos] of Object.entries(layout)) {
    const w = widgets[id];
    if (!w) continue;
    widgets[id] = {
      ...w,
      ...(parent ? { parent } : {}),
      x: pos.x,
      y: pos.y,
      zIndex: pos.zIndex,
      ...('stackCount' in pos ? { stackCount: pos.stackCount } : {}),
    };
  }
}
