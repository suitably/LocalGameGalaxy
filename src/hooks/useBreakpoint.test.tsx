import { createTheme } from '@mui/material/styles';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardLayout, useIsDesktop, useIsPhone } from './useBreakpoint';

const theme = createTheme();
const useMediaQuery = vi.hoisted(() => vi.fn());
vi.mock('@mui/material', () => ({ useMediaQuery }));

type QueryArg = (t: typeof theme) => string;
const Probe = () => <i data-phone={String(useIsPhone())} data-desktop={String(useIsDesktop())} />;

describe('useBreakpoint', () => {
  beforeEach(() => {
    useMediaQuery.mockReset();
  });

  it('returns the matchMedia result of each query', () => {
    useMediaQuery.mockImplementation((q: QueryArg) => q(theme) === theme.breakpoints.down('sm'));
    const html = renderToString(<Probe />);
    expect(html).toContain('data-phone="true"');
    expect(html).toContain('data-desktop="false"');
  });

  it('asks the theme sm-down and md-up queries', () => {
    useMediaQuery.mockReturnValue(false);
    renderToString(<Probe />);
    const queries = useMediaQuery.mock.calls.map(([q]) => (q as QueryArg)(theme));
    expect(queries).toEqual([theme.breakpoints.down('sm'), theme.breakpoints.up('md')]);
  });

  it('puts controls beside the board when the window is low, sideways phones first', () => {
    const Layout = () => <i>{useBoardLayout()}</i>;
    const layoutAt = (width: number, height: number) => {
      useMediaQuery.mockImplementation((query: string) => {
        const px = (name: string, none: number) =>
          Number(new RegExp(`${name}: (\\d+)px`).exec(query)?.[1] ?? none);
        return width > height && width >= px('min-width', 0) && height <= px('max-height', 1e6);
      });
      return renderToString(<Layout />).replace(/<.?i>/g, '');
    };
    expect(layoutAt(844, 390)).toBe('sideways');
    expect(layoutAt(568, 320)).toBe('sideways');
    expect(layoutAt(960, 540)).toBe('beside');
    expect(layoutAt(1366, 768)).toBe('beside');
    expect(layoutAt(700, 600)).toBe('stacked');
    expect(layoutAt(360, 720)).toBe('stacked');
    expect(layoutAt(2560, 1300)).toBe('stacked');
  });
});
