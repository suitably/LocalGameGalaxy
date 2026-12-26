// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../lib/theme';
import { createInitialSheet } from '../logic/qwixxSheet';
import type { QwixxSheetType } from '../logic/types';
import { QwixxScoreSummary } from './QwixxScoreSummary';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { no?: number }) => (opts?.no ? `${key} ${opts.no}` : key),
  }),
}));

describe('QwixxScoreSummary row tiles', () => {
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const show = (sheetType: QwixxSheetType) => {
    const sheet = createInitialSheet('P', sheetType, 0);
    sheet.red = { crossed: [2, 3, 4, 5, 6, 7, 8], isLocked: false };
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <QwixxScoreSummary sheet={sheet} onAddMiss={() => {}} onRemoveMiss={() => {}} />
        </ThemeProvider>,
      ),
    );
  };
  const tile = (label: string) => document.querySelector(`[aria-label="${label}"]`);

  it('names the tiles by row number on the multi-colour sheet (#1672)', () => {
    show('gemixxt_a');
    expect(tile('games.qwixx.row_no 1: 28')).not.toBeNull();
    expect(tile('games.qwixx.row_no 4: 0')).not.toBeNull();
    expect(tile('games.qwixx.red: 28')).toBeNull();
  });

  it('names the tiles by colour where a row has one colour', () => {
    show('classic');
    expect(tile('games.qwixx.red: 28')).not.toBeNull();
    expect(tile('games.qwixx.blue: 0')).not.toBeNull();
  });
});
