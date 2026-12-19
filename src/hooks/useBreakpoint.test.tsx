import { createTheme } from '@mui/material/styles';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useIsDesktop, useIsPhone } from './useBreakpoint';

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
});
