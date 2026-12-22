/**
 * Drawings of a Gartic Phone state, by reference [ID: GARTIC-DRAWINGS]
 *
 * A drawing step holds a blob reference (`modules/room-game/roomBlobs`), not the drawing. The
 * screens get a copy of the state with the drawings put back; one that has not arrived yet is
 * `''`. Inline content (a host or guest on an older app version) passes through.
 */
import { isBlobRef } from '../../../modules/room-game';
import type { GarticGameState, GarticStep } from '../types';

const isReference = (step: GarticStep) => step.type === 'drawing' && isBlobRef(step.content);

/** Every drawing the state names. */
export function garticDrawingRefs(state: GarticGameState): string[] {
  return state.books.flatMap((book) => book.steps.filter(isReference).map((step) => step.content));
}

export function withGarticDrawings(
  state: GarticGameState,
  get: (ref: string) => string | undefined,
): GarticGameState {
  return {
    ...state,
    books: state.books.map((book) => ({
      ...book,
      steps: book.steps.map((step) =>
        isReference(step) ? { ...step, content: get(step.content) ?? '' } : step,
      ),
    })),
  };
}
