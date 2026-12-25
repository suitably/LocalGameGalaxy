import { describe, expect, it } from 'vitest';
import { piecePalette } from '../../../lib/themeTokens';
import { buttonLabelColor } from './buttonLabelColor';

describe('buttonLabelColor', () => {
  it('uses ink on light fills and white on dark ones', () => {
    expect(buttonLabelColor('#FFC233')).toBe(piecePalette.contrastText);
    expect(buttonLabelColor('rgb(20, 30, 80)')).toBe('#FFFFFF');
  });

  it('keeps white for a colour it cannot parse', () => {
    expect(buttonLabelColor('rebeccapurple')).toBe('#FFFFFF');
  });
});
