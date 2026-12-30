// @vitest-environment happy-dom
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import { createTheme, getContrastRatio, ThemeProvider } from '@mui/material/styles';
import { describe, expect, it } from 'vitest';
import { mountForTests } from './testing/mountForTests';
import { baseTheme } from './theme';
import { darkTokens, lightTokens } from './themeTokens';

const COLORS = ['standard', 'primary'] as const;

describe.each([
  ['dark', darkTokens],
  ['light', lightTokens],
] as const)('toggle group in %s mode (DESIGN.md §6)', (mode, tokens) => {
  const mount = mountForTests();
  const theme = createTheme({ palette: { mode }, components: baseTheme.components });

  /** Styles of the chosen and of the other option, as the browser resolves them. */
  const options = async (color: (typeof COLORS)[number], disabled = false) => {
    await mount(
      <ThemeProvider theme={theme}>
        <ToggleButtonGroup exclusive value="a" color={color} disabled={disabled}>
          <ToggleButton value="a">A</ToggleButton>
          <ToggleButton value="b">B</ToggleButton>
        </ToggleButtonGroup>
      </ThemeProvider>,
    );
    return [...document.querySelectorAll('button')].map((el) => getComputedStyle(el));
  };

  it.each(COLORS)('fills the chosen option of a %s group yellow', async (color) => {
    const [chosen, other] = await options(color);
    expect(chosen.backgroundColor).toBe(tokens.primary.main);
    expect(chosen.color).toBe(tokens.primary.contrastText);
    expect(getContrastRatio(chosen.color, chosen.backgroundColor)).toBeGreaterThanOrEqual(4.5);
    expect(other.backgroundColor).not.toBe(chosen.backgroundColor);
  });

  it('shows the chosen option of a disabled group without the yellow', async () => {
    const [chosen] = await options('standard', true);
    expect(chosen.backgroundColor).toBe(tokens.bg.raised);
    expect(chosen.color).toBe(tokens.text.disabled);
  });
});
