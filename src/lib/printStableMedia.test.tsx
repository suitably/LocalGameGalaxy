// @vitest-environment happy-dom
import { ThemeProvider } from '@mui/material/styles';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useIsDesktop, useIsPhone } from '../hooks/useBreakpoint';
import { appTheme } from './theme';
import { tvTheme } from './themeTv';

/** A window whose width queries answer for `width`, like the paper does during a print. */
let width = 1200;
let lists: (() => void)[] = [];
const fakeMatchMedia = (query: string) => {
  const px = (name: string, none: number) =>
    Number(new RegExp(`${name}:\\s*([\\d.]+)px`).exec(query)?.[1] ?? none);
  return {
    get matches() {
      return width >= px('min-width', 0) && width <= px('max-width', Infinity);
    },
    // MUI listens to the colour scheme of the system through the old names; it plays no part here.
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_: string, notify: () => void) => lists.push(notify),
    removeEventListener: (_: string, notify: () => void) => {
      lists = lists.filter((entry) => entry !== notify);
    },
  };
};
const resizeTo = (next: number) =>
  act(() => {
    width = next;
    [...lists].forEach((notify) => notify());
  });
const fire = (type: 'beforeprint' | 'afterprint') =>
  act(() => {
    window.dispatchEvent(new Event(type));
  });

const Probe = () => {
  const desktop = useIsDesktop();
  const phone = useIsPhone();
  return <>{desktop ? 'desktop' : phone ? 'phone' : 'tablet'}</>;
};

describe.each([
  ['app', appTheme],
  ['TV', tvTheme],
])('printStableMatchMedia through the %s theme', (_, theme) => {
  let root: Root;
  let box: HTMLElement;
  const render = () =>
    act(() =>
      root.render(
        <ThemeProvider theme={theme}>
          <Probe />
        </ThemeProvider>,
      ),
    );

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', fakeMatchMedia);
    width = 1200;
    lists = [];
    box = document.createElement('div');
    root = createRoot(box);
    render();
  });

  afterEach(() => {
    act(() => root.unmount());
    expect(lists).toEqual([]);
    vi.unstubAllGlobals();
  });

  it('keeps the layout of the window on paper, also when the page renders again', () => {
    fire('beforeprint');
    resizeTo(794);
    render();
    expect(box.textContent).toBe('desktop');
    resizeTo(1200);
    fire('afterprint');
    expect(box.textContent).toBe('desktop');
  });

  it('takes over a window size that changed while the print dialog was open', () => {
    fire('beforeprint');
    resizeTo(400);
    expect(box.textContent).toBe('desktop');
    fire('afterprint');
    expect(box.textContent).toBe('phone');
  });

  it('follows the window when nothing is printed', () => {
    resizeTo(794);
    expect(box.textContent).toBe('tablet');
    resizeTo(1200);
    expect(box.textContent).toBe('desktop');
  });
});

it.each(['window', 'matchMedia'])('matches nothing without %s', (missing) => {
  vi.stubGlobal(missing, undefined);
  const html = renderToString(
    <ThemeProvider theme={tvTheme}>
      <Probe />
    </ThemeProvider>,
  );
  vi.unstubAllGlobals();
  expect(html).toBe('tablet');
});
