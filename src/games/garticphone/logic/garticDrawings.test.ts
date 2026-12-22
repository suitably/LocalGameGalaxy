import { describe, expect, it } from 'vitest';
import { parseSceneData } from '../../../modules/drawing/excalidrawScene';
import { blobRef } from '../../../modules/room-game';
import { createInitialGarticState, submitPlayerGarticStep } from '../garticEngine';
import type { GarticGameState } from '../types';
import {
  DRAWING_UNAVAILABLE,
  OUTDATED_APP_NOTICE,
  garticDrawingContent,
  garticDrawingRefs,
  withGarticDrawings,
} from './garticDrawings';

const ref = blobRef('{"elements":[]}');
const standIn = garticDrawingContent(ref);

function state(): GarticGameState {
  const players = ['h', 'a'].map((id) => ({ id, name: id }));
  let s = createInitialGarticState('h', 'h', 'ROOM', players);
  // A guess that looks like a stand-in stays text.
  s = submitPlayerGarticStep(s, 'h', standIn);
  s = submitPlayerGarticStep(s, 'a', 'a dog');
  s = submitPlayerGarticStep(s, 'h', standIn);
  return submitPlayerGarticStep(s, 'a', '{"inline":true}');
}

describe('Gartic drawings by reference', () => {
  it('lists the references of drawing steps only', () => {
    expect(garticDrawingRefs(state())).toEqual([ref]);
  });

  it('puts drawings back, empty while missing, and keeps inline ones', () => {
    const drawings = (s: GarticGameState) =>
      s.books.flatMap((b) => b.steps.filter((x) => x.type === 'drawing').map((x) => x.content));
    const pending = withGarticDrawings(state(), () => undefined);
    expect(drawings(pending).sort()).toEqual(['', '{"inline":true}']);
    const loaded = withGarticDrawings(state(), () => 'loaded');
    expect(drawings(loaded).sort()).toEqual(['loaded', '{"inline":true}']);
  });

  it('marks a given-up drawing', () => {
    const lost = withGarticDrawings(
      state(),
      () => undefined,
      () => true,
    );
    const contents = lost.books.flatMap((b) => b.steps.map((s) => s.content));
    expect(contents).toContain(DRAWING_UNAVAILABLE);
  });

  it('shows an app from before the references an update notice', () => {
    // What the old viewer does with a drawing step: parse it as a scene.
    const scene = parseSceneData(standIn);
    expect(scene.elements).toHaveLength(1);
    expect(scene.elements[0]).toMatchObject({ type: 'text', text: OUTDATED_APP_NOTICE });
  });
});
