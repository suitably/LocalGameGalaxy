import { describe, expect, it } from 'vitest';
import { blobRef } from '../../../modules/room-game';
import { createInitialGarticState, submitPlayerGarticStep } from '../garticEngine';
import type { GarticGameState } from '../types';
import { garticDrawingRefs, withGarticDrawings } from './garticDrawings';

const ref = blobRef('{"elements":[]}');

function state(): GarticGameState {
  const players = ['h', 'a'].map((id) => ({ id, name: id }));
  let s = createInitialGarticState('h', 'h', 'ROOM', players);
  // A guess that looks like a reference stays text.
  s = submitPlayerGarticStep(s, 'h', ref);
  s = submitPlayerGarticStep(s, 'a', 'a dog');
  s = submitPlayerGarticStep(s, 'h', ref);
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
});
