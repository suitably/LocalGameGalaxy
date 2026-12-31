/**
 * Hidden zones on the table: draw a new one, pick the one to change [ID: HOOK-TABLETOP-HIDDEN-ZONE-TOOL]
 *
 * The toolbar button only starts drawing; the zone is created where the viewer draws it and stays
 * selected, so its resize handles show at once. A press outside a selected zone or Escape ends it.
 */
import { useEffect, useState } from 'react';
import type { Dispatch } from 'react';
import { localId } from '../../../lib/secureRandom';
import { isPageKey } from '../../../lib/keyboard';
import {
  canEditZone,
  createHiddenZone,
  type ZoneEditor,
  type ZoneRect,
} from '../logic/hiddenZoneLogic';
import type { TabletopAction } from '../logic/tabletopReducer';
import type { HiddenZone } from '../logic/types';

/** Marks the grip and handles of a zone; a press on them keeps it selected. */
export const ZONE_FRAME_ATTRIBUTE = 'data-zone-frame';

export function useHiddenZoneTool(
  /** The viewer: seat, its colour (for new zones) and what the device may change. */
  viewer: ZoneEditor & { color?: string },
  dispatch: Dispatch<TabletopAction>,
) {
  const [drawing, setDrawing] = useState(false);
  const [selectedId, select] = useState<string | null>(null);
  const { seat, color } = viewer;

  useEffect(() => {
    if (!drawing && selectedId === null) return;
    const onPointerDown = (e: PointerEvent) => {
      const frame = (e.target as Element | null)?.closest?.(`[${ZONE_FRAME_ATTRIBUTE}]`);
      if (!frame) select(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isPageKey(e)) return;
      setDrawing(false);
      select(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [drawing, selectedId]);

  return {
    drawing,
    toggleDrawing: () => setDrawing((on) => !on),
    selectedId,
    select,
    canEdit: (zone: HiddenZone) => canEditZone(zone, viewer),
    /**
     * Edit mode: zones are dragged like widgets, anywhere on their body. A revealed zone of
     * somebody else lets presses through to its pieces; its grip moves it.
     */
    canDragBody: (zone: HiddenZone) =>
      viewer.editMode &&
      canEditZone(zone, viewer) &&
      (!zone.revealed || (seat !== undefined && zone.ownerSeat === seat)),
    /** The corner handles show: in edit mode always, while playing on the selected zone. */
    isResizable: (zone: HiddenZone) => viewer.editMode || selectedId === zone.id,
    /** Ends drawing with a new zone of the viewer's seat. */
    addZone: (rect: ZoneRect) => {
      const zone = createHiddenZone(localId('hz'), rect, { ownerSeat: seat, color });
      dispatch({ type: 'ADD_HIDDEN_ZONE', payload: { zone } });
      setDrawing(false);
      select(zone.id);
    },
  };
}

export type HiddenZoneTool = ReturnType<typeof useHiddenZoneTool>;
