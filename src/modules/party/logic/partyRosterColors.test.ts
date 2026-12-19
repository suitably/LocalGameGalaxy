import { describe, expect, it } from 'vitest';
import { pieceColorForSlot } from '../../../lib/themeTokens';
import { PLAYER_COLORS, colorForSlot } from './partyRoster';

describe('colorForSlot', () => {
  it('delegates to pieceColorForSlot: same colours, same order, wraps', () => {
    for (let i = 0; i < PLAYER_COLORS.length * 2; i++) {
      expect(colorForSlot(i)).toBe(pieceColorForSlot(i));
      expect(colorForSlot(i)).toBe(PLAYER_COLORS[i % PLAYER_COLORS.length]);
    }
  });
});
