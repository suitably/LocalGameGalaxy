import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Box } from '@mui/material';
import { decomposeColor, getContrastRatio, ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../theme';

type Rgb = [number, number, number];

const over = (colour: string, below: Rgb): Rgb => {
  const [r, g, b, alpha = 1] = decomposeColor(colour).values;
  return [r, g, b].map((c, i) => c * alpha + below[i] * (1 - alpha)) as Rgb;
};

/** Colour of a spot in `path` (outermost element first): its fills, then `content`, faded by every opacity. */
const paint = ([el, ...inner]: Element[], below: Rgb, content?: string): Rgb => {
  if (!el) return content ? over(content, below) : below;
  const { backgroundColor, opacity } = getComputedStyle(el);
  const filled =
    !backgroundColor || backgroundColor === 'transparent' ? below : over(backgroundColor, below);
  const share = opacity === '' ? 1 : Number(opacity);
  const painted = paint(inner, filled, content);
  return painted.map((c, i) => c * share + below[i] * (1 - share)) as Rgb;
};

/** Contrast of the text or icon in `el` with what is behind it, from the computed styles. */
export const contrastOf = (el: Element): number => {
  const path: Element[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) path.unshift(e);
  const css = (content?: string) => `rgb(${paint(path, [255, 255, 255], content).join(', ')})`;
  return getContrastRatio(css(getComputedStyle(el).color), css());
};

/** Renders into the document of happy-dom, on the page colour of `mode`; returns the clean-up. */
export const renderInMode = (mode: 'light' | 'dark', node: ReactNode): (() => void) => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme} storageManager={null} defaultMode={mode}>
        <Box sx={{ bgcolor: 'background.default' }}>{node}</Box>
      </ThemeProvider>,
    ),
  );
  return () => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  };
};

export const renderLight = (node: ReactNode): (() => void) => renderInMode('light', node);
