/**
 * Drawings of a Gartic Phone state, by reference [ID: GARTIC-DRAWINGS]
 *
 * A drawing step does not hold the drawing but a small stand-in that names its blob reference
 * (`modules/room-game/roomBlobs`). The stand-in is itself a drawable scene: an app version from
 * before the references shows it as it is, so its player reads "update the app" instead of
 * seeing an empty canvas. The screens get a copy of the state with the drawings put back; one
 * that has not arrived yet is `''`, one that was given up `DRAWING_UNAVAILABLE`. Inline drawings
 * (older app version) pass through.
 */
import { isBlobRef } from '../../../modules/room-game';
import type { GarticGameState, GarticStep } from '../types';

/** Read by players of an old version, which has no string for it: both app languages. */
export const OUTDATED_APP_NOTICE = 'Bitte App aktualisieren\nPlease update the app';

/** In place of a drawing no device in the room sent. */
export const DRAWING_UNAVAILABLE = 'unavailable';

const PREFIX = '{"drawingRef":"';

export function garticDrawingContent(ref: string): string {
  const notice = {
    id: 'outdated-app',
    type: 'text',
    x: 0,
    y: 0,
    width: 300,
    height: 60,
    angle: 0,
    strokeColor: 'black',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: 1,
    version: 1,
    versionNonce: 1,
    isDeleted: false,
    boundElements: null,
    updated: 1,
    link: null,
    locked: false,
    text: OUTDATED_APP_NOTICE,
    originalText: OUTDATED_APP_NOTICE,
    fontSize: 24,
    fontFamily: 2,
    textAlign: 'left',
    verticalAlign: 'top',
    containerId: null,
    lineHeight: 1.25,
  };
  return JSON.stringify({ drawingRef: ref, elements: [notice], appState: {}, files: {} });
}

/** The reference a drawing step names, or `null` for an inline drawing and for text steps. */
function refOf(step: GarticStep): string | null {
  if (step.type !== 'drawing' || !step.content.startsWith(PREFIX)) return null;
  const ref = step.content.slice(PREFIX.length, step.content.indexOf('"', PREFIX.length));
  return isBlobRef(ref) ? ref : null;
}

/** Every drawing the state names. */
export function garticDrawingRefs(state: GarticGameState): string[] {
  return state.books.flatMap((book) => book.steps.flatMap((step) => refOf(step) ?? []));
}

export function withGarticDrawings(
  state: GarticGameState,
  get: (ref: string) => string | undefined,
  isLost: (ref: string) => boolean = () => false,
): GarticGameState {
  return {
    ...state,
    books: state.books.map((book) => ({
      ...book,
      steps: book.steps.map((step) => {
        const ref = refOf(step);
        if (ref === null) return step;
        return { ...step, content: get(ref) ?? (isLost(ref) ? DRAWING_UNAVAILABLE : '') };
      }),
    })),
  };
}
