/**
 * Where the move grip of a hidden zone lies: beside the zone, off the pieces [ID: LOGIC-TABLETOP-ZONE-GRIP]
 *
 * The grip keeps its size on the screen, so on a phone that shows the whole table it covers far
 * more of it than on a desktop. It takes the first side where it covers no piece: in Liar's Dice
 * the buttons "New round" and "Next turn" lie right above the first player's cup.
 */
import type { Box } from './fitView';
import type { TabletopWidget } from './types';

export type GripSide = 'top' | 'right' | 'left' | 'bottom';

const SIDES: GripSide[] = ['top', 'right', 'left', 'bottom'];

/**
 * Centre of the grip, relative to the zone's top left corner. `size` is the grip in table units.
 * Left and right it keeps half its size away from the zone, so it covers no corner handle.
 */
export function gripCenter(
  zone: Pick<Box, 'width' | 'height'>,
  side: GripSide,
  size: number,
): { x: number; y: number } {
  if (side === 'top') return { x: zone.width / 2, y: -size / 2 };
  if (side === 'bottom') return { x: zone.width / 2, y: zone.height + size / 2 };
  return { x: side === 'left' ? -size : zone.width + size, y: zone.height / 2 };
}

/** A board-sized pinned piece is the ground the others lie on. */
const isGround = (w: TabletopWidget) => w.pinned && (w.width >= 500 || w.height >= 500);

/** The first side with room on the table and no piece below the grip; else above, or below. */
export function gripSide(
  table: { width: number; height: number },
  zone: Box,
  size: number,
  pieces: readonly TabletopWidget[],
): GripSide {
  const free = SIDES.find((side) => {
    const center = gripCenter(zone, side, size);
    const x = zone.x + center.x - size / 2;
    const y = zone.y + center.y - size / 2;
    if (x < 0 || y < 0 || x + size > table.width || y + size > table.height) return false;
    return !pieces.some(
      (w) =>
        !isGround(w) && w.x < x + size && w.x + w.width > x && w.y < y + size && w.y + w.height > y,
    );
  });
  return free ?? (zone.y >= size ? 'top' : 'bottom');
}
