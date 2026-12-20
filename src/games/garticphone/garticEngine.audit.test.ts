import { describe, it, expect } from 'vitest';
import {
  addPlayerToGarticGame,
  createInitialGarticState,
  submitPlayerGarticStep,
} from './garticEngine';
import type { GarticGameState } from './types';

const play = (state: GarticGameState): GarticGameState => {
  let s = state;
  let guard = 0;
  while (s.phase !== 'reveal' && guard++ < 50) {
    for (const p of s.players) s = submitPlayerGarticStep(s, p.id, `${p.id}@${s.roundIndex}`);
  }
  return s;
};

describe('garticEngine audit', () => {
  it('nobody works on a book they already wrote in, also after a mid-game join', () => {
    const players = [
      { id: 'p1', name: 'P1', ready: true },
      { id: 'p2', name: 'P2', ready: true },
    ];
    let s = createInitialGarticState('p1', 'P1', 'R', players);
    s = submitPlayerGarticStep(s, 'p1', 'a');
    s = submitPlayerGarticStep(s, 'p2', 'b');
    s = addPlayerToGarticGame(s, { id: 'p3', name: 'P3' });
    const end = play(s);
    for (const book of end.books) {
      const authors = book.steps.map((st) => st.authorId);
      expect(new Set(authors).size).toBe(authors.length);
    }
  });
});
