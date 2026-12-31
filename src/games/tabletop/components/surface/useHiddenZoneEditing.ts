/**
 * Drag/resize of the hidden zones the viewer may change [ID: GAME-TABLETOP-HIDDEN-ZONE-EDITING]
 * Keeps a live preview rect while dragging; commits once on pointer-up.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { HiddenZone } from '../../logic/types';
import { resizeZone, type ZoneRect } from '../../logic/hiddenZoneLogic';
import { startBoardDrag, type BoardDrag } from '../../hooks/boardDrag';

export type ZoneCorner = 'nw' | 'ne' | 'sw' | 'se';

interface Options {
  table: { width: number; height: number };
  canEdit: (zone: HiddenZone) => boolean;
  onMove: (id: string, dx: number, dy: number) => void;
  onResize: (id: string, rect: ZoneRect) => void;
  /** Whether the zone may be dropped at `rect` (`logic/zonePlacement.ts`). */
  canPlace: (zone: HiddenZone, rect: ZoneRect) => boolean;
  /** The zone was dropped where it may not lie; it stays where it was. */
  onBlocked: () => void;
}

export function computeZoneRect(
  table: { width: number; height: number },
  origin: ZoneRect,
  corner: ZoneCorner | null,
  dx: number,
  dy: number,
): ZoneRect {
  if (!corner) {
    const x = Math.min(Math.max(0, origin.x + dx), Math.max(0, table.width - origin.width));
    const y = Math.min(Math.max(0, origin.y + dy), Math.max(0, table.height - origin.height));
    return { ...origin, x, y };
  }
  const west = corner.includes('w');
  const north = corner.startsWith('n');
  const raw = {
    x: west ? origin.x + dx : origin.x,
    y: north ? origin.y + dy : origin.y,
    width: west ? origin.width - dx : origin.width + dx,
    height: north ? origin.height - dy : origin.height + dy,
  };
  const out = resizeZone(table, raw);
  // Anchor the opposite edge when the minimum size clamps the dragged edge.
  if (west) out.x = Math.min(out.x, origin.x + origin.width - out.width);
  if (north) out.y = Math.min(out.y, origin.y + origin.height - out.height);
  return resizeZone(table, out);
}

export function useHiddenZoneEditing(options: Options) {
  const { canEdit, canPlace } = options;
  const [preview, setPreview] = useState<{ id: string; rect: ZoneRect } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => () => cleanup.current?.(), []);

  const begin = (e: React.PointerEvent, zone: HiddenZone, corner: ZoneCorner | null) => {
    if (!canEdit(zone) || e.button > 0) return;
    e.stopPropagation();
    e.preventDefault();
    const { id, x, y, width, height } = zone;
    const origin = { x, y, width, height };
    const rectAt = ({ from, to }: BoardDrag) =>
      computeZoneRect(
        latest.current.table,
        origin,
        corner,
        Math.round(to.x - from.x),
        Math.round(to.y - from.y),
      );
    const done = () => {
      cleanup.current = null;
      setPreview(null);
    };
    cleanup.current?.();
    cleanup.current = startBoardDrag(e, {
      onMove: (drag) => drag.moved && setPreview({ id, rect: rectAt(drag) }),
      onEnd: (drag) => {
        done();
        if (!drag.moved) return;
        const rect = rectAt(drag);
        if (!latest.current.canPlace(zone, rect)) latest.current.onBlocked();
        else if (corner) latest.current.onResize(id, rect);
        else latest.current.onMove(id, rect.x - x, rect.y - y);
      },
      onCancel: done,
    });
  };

  /** Live rect to render for a zone (preview while dragging, stored rect otherwise). */
  const getRect = useCallback(
    (zone: HiddenZone): ZoneRect =>
      preview?.id === zone.id
        ? preview.rect
        : { x: zone.x, y: zone.y, width: zone.width, height: zone.height },
    [preview],
  );

  return {
    getRect,
    /** The zone is being dragged over a place it may not have. */
    isBlocked: (zone: HiddenZone) => preview?.id === zone.id && !canPlace(zone, preview.rect),
    onBodyPointerDown: (e: React.PointerEvent, zone: HiddenZone) => begin(e, zone, null),
    onCornerPointerDown: (e: React.PointerEvent, zone: HiddenZone, corner: ZoneCorner) =>
      begin(e, zone, corner),
  };
}
