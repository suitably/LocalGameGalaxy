/**
 * Putting a widget into a holder and taking it out again [ID: LOGIC-TABLETOP-HOLDER-MEMBERSHIP]
 */
import type { CardWidget, HolderWidget, TabletopWidget } from '../types';
import { applyLayout, layoutHand, layoutHolderChildren } from '../holderLayout';
import { isHandHolder } from '../handHolder';

/** Drops `childId` from every holder (mutates the map); hands re-lay their remaining cards. */
export function removeFromHolderAndUpdateHand(
  widgets: Record<string, TabletopWidget>,
  childId: string,
) {
  for (const [wId, w] of Object.entries(widgets)) {
    if (w.type !== 'holder') continue;
    const h = w as HolderWidget;
    if (!h.childIds?.includes(childId)) continue;
    const updatedH = { ...h, childIds: h.childIds.filter((id) => id !== childId) };
    widgets[wId] = updatedH;
    if (isHandHolder(updatedH)) {
      applyLayout(widgets, layoutHand(updatedH, updatedH.childIds, widgets));
    }
  }
}

/** A card taken into a hand shows its face there (#924; mutates the map). */
export function showFaceInHand(
  widgets: Record<string, TabletopWidget>,
  holder: HolderWidget,
  childId: string,
) {
  const child = widgets[childId];
  if (child?.type === 'card' && isHandHolder(holder) && !(child as CardWidget).faceUp) {
    widgets[childId] = { ...child, faceUp: true, activeFace: 1 } as CardWidget;
  }
}

/**
 * Puts a widget that just left a deck or bag, and so has no dropped place, into `holder`
 * (mutates the map): `childIds` and `parent` always change together.
 */
export function addDrawnToHolder(
  widgets: Record<string, TabletopWidget>,
  holder: HolderWidget,
  childId: string,
) {
  const index = holder.childIds.length;
  const filled = { ...holder, childIds: [...holder.childIds, childId] };
  widgets[holder.id] = filled;
  const child = widgets[childId];
  if (!child) return;
  const others = Object.values(widgets).filter((w) => w.id !== childId);
  const topZ = Math.max(0, ...others.map((w) => w.zIndex || 0));
  // Where it starts in a holder without a layout (game board); a layout moves it.
  const spread = Math.min(30, (holder.width - 40) / (index + 1));
  widgets[childId] = {
    ...child,
    parent: holder.id,
    x: holder.x + 10 + index * spread,
    y: holder.y + 10,
    zIndex: topZ + 1,
  };
  showFaceInHand(widgets, holder, childId);
  applyLayout(widgets, layoutHolderChildren(filled, widgets, childId), holder.id);
}
