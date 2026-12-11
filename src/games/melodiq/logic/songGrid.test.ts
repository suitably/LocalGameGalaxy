import { describe, expect, it } from 'vitest';
import { cardGridSizes } from './songGrid';

describe('cardGridSizes', () => {
  it('maps the preset sizes', () => {
    expect(cardGridSizes('small', 6)).toEqual({ xs: 6, sm: 4, md: 3, lg: 2 });
    expect(cardGridSizes('medium', 6)).toEqual({ xs: 6, sm: 4, md: 4, lg: 3 });
    expect(cardGridSizes('large', 6)).toEqual({ xs: 12, sm: 6, md: 4, lg: 3 });
  });
  it('falls back to small for unknown sizes', () => {
    expect(cardGridSizes('huge', 6)).toEqual(cardGridSizes('small', 6));
  });
  it('derives custom columns from the target', () => {
    expect(cardGridSizes('custom', 6)).toEqual({ xs: 6, sm: 4, md: 12 / 5, lg: 2 });
    expect(cardGridSizes('custom', 1)).toEqual({ xs: 12, sm: 12, md: 12, lg: 12 });
  });
  it('uses the default target for invalid values', () => {
    expect(cardGridSizes('custom', Number.NaN)).toEqual(cardGridSizes('custom', 6));
  });
});
