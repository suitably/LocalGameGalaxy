import { describe, expect, it } from 'vitest';
import { appTheme, baseTheme } from './theme';
import { motion } from './themeTokens';

describe.each([
  ['appTheme', appTheme],
  ['baseTheme', baseTheme],
])('motion tokens in %s (DESIGN.md §6)', (_name, theme) => {
  it('maps every MUI duration onto the two steps', () => {
    const { short, standard } = motion.duration;
    expect(theme.transitions.duration).toEqual({
      shortest: short,
      shorter: short,
      short,
      standard,
      complex: standard,
      enteringScreen: standard,
      leavingScreen: standard,
    });
  });

  it('uses one curve for every MUI easing', () => {
    expect(new Set(Object.values(theme.transitions.easing))).toEqual(
      new Set([motion.easing.standard]),
    );
  });
});
