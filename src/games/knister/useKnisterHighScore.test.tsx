// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { INITIAL_KNISTER_ROOM, knisterRoomReducer } from './logic/knisterRoom';
import { useKnisterHighScore } from './useKnisterHighScore';

const stored = () => storage.get(STORAGE_KEYS.KNISTER_HIGHSCORE, '0');

describe('Knister high score of this device (#1687)', () => {
  let root: Root;
  let shown = 0;
  const Page = ({ score }: { score: number | null }) => {
    shown = useKnisterHighScore(score);
    return null;
  };
  const show = (score: number | null) => act(() => root.render(<Page score={score} />));

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    storage.set(STORAGE_KEYS.KNISTER_HIGHSCORE, '50');
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    storage.remove(STORAGE_KEYS.KNISTER_HIGHSCORE);
    vi.unstubAllGlobals();
  });

  it('rises with a better finished game and is kept for the next ones', () => {
    show(null);
    expect([shown, stored()]).toEqual([50, '50']);
    show(72);
    expect([shown, stored()]).toEqual([72, '72']);
    show(null);
    show(30);
    expect([shown, stored()]).toEqual([72, '72']);
  });

  it("does not change on the host when a guest's sheet ends the game", () => {
    const grid = Array.from({ length: 5 }, () => Array<number | null>(5).fill(7));
    grid[4][4] = null;
    const over = knisterRoomReducer(
      {
        ...INITIAL_KNISTER_ROOM,
        hostId: 'host',
        players: [{ id: 'guest', name: 'Ben', grid, isFilled: false }],
        currentRoll: { die1: 3, die2: 4, sum: 7 },
        rollCount: 25,
      },
      { type: 'PLACE', row: 4, col: 4, playerId: 'guest' },
    );
    expect(over.isGameOver).toBe(true);
    expect(stored()).toBe('50');
  });
});
