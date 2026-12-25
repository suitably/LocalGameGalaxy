import { describe, expect, it } from 'vitest';
import { createTheme, getContrastRatio, type Theme } from '@mui/material/styles';
import { controlOverrides } from './themeControls';
import { lightTokens } from './themeTokens';

const light = createTheme({
  palette: { mode: 'light', primary: { ...lightTokens.primary } },
});

type StyleFn = (p: { theme: Theme }) => Record<string, unknown>;

/** Every colour the primary variant of a control paints, however deeply its selectors nest. */
const colours = (value: unknown, key = ''): string[] => {
  if (typeof value === 'string') return /color/i.test(key) ? [value] : [];
  return Object.entries((value ?? {}) as object).flatMap(([k, v]) => colours(v, k));
};

const primaryVariant = (name: keyof typeof controlOverrides) => {
  const override = controlOverrides[name] as { variants?: { props: object; style: StyleFn }[] };
  const found = override.variants?.find((v) => (v.props as { color?: string }).color === 'primary');
  return found?.style({ theme: light });
};

describe('primary-coloured controls on light surfaces (DESIGN.md §2.2)', () => {
  it.each([
    'MuiIconButton',
    'MuiCheckbox',
    'MuiRadio',
    'MuiSlider',
    'MuiSwitch',
    'MuiFormLabel',
    'MuiInputLabel',
    'MuiInput',
    'MuiOutlinedInput',
    'MuiCircularProgress',
    'MuiLinearProgress',
  ] as const)('%s reaches 3:1 against the surface', (name) => {
    const used = colours(primaryVariant(name));
    expect(used.length).toBeGreaterThan(0);
    for (const colour of used) {
      expect(getContrastRatio(colour, lightTokens.bg.surface)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('secondary button and input (DESIGN.md §6)', () => {
  it('fills both with bg.raised', () => {
    const button = controlOverrides.MuiButton?.variants?.[0].style as unknown as StyleFn;
    expect(button({ theme: light })).toMatchObject({
      backgroundColor: lightTokens.bg.raised,
      color: lightTokens.text.primary,
    });
    const input = controlOverrides.MuiOutlinedInput?.styleOverrides?.root as unknown as StyleFn;
    expect(input({ theme: light })).toMatchObject({ backgroundColor: lightTokens.bg.raised });
  });
});
