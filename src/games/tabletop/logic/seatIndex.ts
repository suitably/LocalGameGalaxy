/**
 * Seat numbers: one convention for `SeatWidget.index` and `ownerSeat` [ID: LOGIC-TABLETOP-SEAT-INDEX]
 *
 * Both count from 0, like the room's `seat` parameter; only what people read counts from 1
 * ("Player 1" is seat 0). Imports convert, so everything else compares the numbers directly.
 */
import type { SeatWidget, TabletopWidget } from './types';
import { isHandHolderWidget } from './handHolder';

/** The number people read for a seat. */
export const seatNumber = (seatIndex: number): number => seatIndex + 1;

/** Whether a name carries the seat's "Player N" (VirtualTabletop: "Player 1 - Roads" is seat 0). */
export function namesSeat(name: string | undefined, seatIndex: number): boolean {
  const match = /player\s*(\d+)/i.exec(name ?? '');
  return match !== null && Number(match[1]) === seatNumber(seatIndex);
}

/** Whether a widget belongs to a seat: `ownerSeat`, or without one its "Player N" id. */
export const ownsSeat = (w: TabletopWidget, seatIndex: number): boolean =>
  typeof w.ownerSeat === 'number' ? w.ownerSeat === seatIndex : namesSeat(w.id, seatIndex);

/** Pieces numbered by the old VirtualTabletop import: "Player 2 …" got `ownerSeat: 2`. */
const isOldPiece = (w: TabletopWidget): boolean =>
  w.type === 'token' &&
  typeof w.ownerSeat === 'number' &&
  namesSeat(w.parent || w.supplyHolderId || w.id, w.ownerSeat - 1);

/**
 * Tables saved before the convention hold imported seats 1..n next to hands 0..n-1. Such seats and
 * their pieces move to 0-based. Tables whose hands already match their seats stay as they are.
 */
export function seatsFromZero(
  widgets: Record<string, TabletopWidget>,
): Record<string, TabletopWidget> {
  const seats = Object.values(widgets).filter((w): w is SeatWidget => w.type === 'seat');
  const indexes = seats.map((s) => s.index);
  if (seats.length === 0 || Math.min(...indexes) !== 1) return widgets;
  const all = Object.values(widgets);
  const owners = new Set(all.filter(isHandHolderWidget).map((h) => h.ownerSeat));
  owners.delete(undefined);
  const oneBased =
    owners.size > 0 ? owners.has(0) && !owners.has(Math.max(...indexes)) : all.some(isOldPiece);
  if (!oneBased) return widgets;
  return Object.fromEntries(
    Object.entries(widgets).map(([id, w]) => {
      if (w.type === 'seat') {
        const seat = w as SeatWidget;
        return [id, { ...seat, index: seat.index - 1 } as TabletopWidget];
      }
      return [id, isOldPiece(w) ? { ...w, ownerSeat: w.ownerSeat! - 1 } : w];
    }),
  );
}
