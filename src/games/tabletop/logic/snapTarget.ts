/**
 * The drop target under a dragged or played piece [ID: LOGIC-TABLETOP-SNAP-TARGET]
 *
 * The drop, the highlight while dragging and `pieceDrop` (a hand card or supply piece put on the
 * table, also from a phone) share it, so a piece goes where the highlight says.
 */
import { isBoardSnapTarget } from './boardFilter';
import { liesOn } from './holderPile';
import type { TabletopWidget } from './types';

const z = (w: TabletopWidget) => w.zIndex || 0;
const area = (w: TabletopWidget) => w.width * w.height;

/**
 * Snap target (deck or board holder) under the centre of a widget at x/y, if any. Of several the
 * one on top (#2708): the highest `zIndex`, where a deck counts at least as high as the holders it
 * lies in, then a deck before a holder, the smaller frame, and the later one, which is drawn above.
 */
export function findSnapTargetAt(
  widgets: Record<string, TabletopWidget>,
  x: number,
  y: number,
  width: number,
  height: number,
  draggedType?: TabletopWidget['type'],
): string | null {
  const piece = { x, y, width, height };
  const hits = Object.entries(widgets)
    .filter(([, w]) => isBoardSnapTarget(w, draggedType) && liesOn(piece, w))
    .map(([id, w]) => ({ id, w }));
  if (hits.length < 2) return hits[0]?.id ?? null;

  const holders = hits.filter(({ w }) => w.type === 'holder');
  const level = (w: TabletopWidget) =>
    w.type === 'deck'
      ? Math.max(
          z(w),
          ...holders.filter((h) => w.parent === h.id || liesOn(w, h.w)).map((h) => z(h.w)),
        )
      : z(w);
  const ranked = hits.map(({ id, w }) => ({ id, w, level: level(w) }));
  return ranked.reduce((best, next) => {
    const diff =
      next.level - best.level ||
      Number(next.w.type === 'deck') - Number(best.w.type === 'deck') ||
      area(best.w) - area(next.w);
    return diff >= 0 ? next : best;
  }).id;
}
