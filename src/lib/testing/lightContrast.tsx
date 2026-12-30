import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { decomposeColor, getContrastRatio, ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../theme';
import { lightTokens } from '../themeTokens';

type Rgb = [number, number, number];

const over = (colour: string, below: Rgb): Rgb => {
  const [r, g, b, alpha = 1] = decomposeColor(colour).values;
  return [r, g, b].map((c, i) => c * alpha + below[i] * (1 - alpha)) as Rgb;
};

/** What is behind the content of `el`: the fills of it and its ancestors, on a white surface. */
const fillBehind = (el: Element | null): Rgb => {
  if (!el) return over(lightTokens.bg.surface, [255, 255, 255]);
  const fill = getComputedStyle(el).backgroundColor;
  const below = fillBehind(el.parentElement);
  return !fill || fill === 'transparent' ? below : over(fill, below);
};

/** Contrast of the text or icon in `el` with what is behind it, from the computed styles. */
export const contrastOf = (el: Element): number => {
  const behind = fillBehind(el);
  const css = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;
  return getContrastRatio(css(over(getComputedStyle(el).color, behind)), css(behind));
};

/** Renders into the document of happy-dom with the app theme in light mode; returns the clean-up. */
export const renderLight = (node: ReactNode): (() => void) => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme} storageManager={null} defaultMode="light">
        {node}
      </ThemeProvider>,
    ),
  );
  return () => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  };
};
