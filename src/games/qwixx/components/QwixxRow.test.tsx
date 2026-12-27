// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../lib/theme';
import { getSheetRows } from '../logic/sheetDefinitions';
import type { QwixxSheetType, RowState } from '../logic/types';
import { QwixxRow } from './QwixxRow';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const RED = 'games.qwixx.red';

describe('QwixxRow for screen readers (#1661)', () => {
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

  const show = (sheetType: QwixxSheetType, rowState: RowState) =>
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <QwixxRow
            color="red"
            rowDef={getSheetRows(sheetType, 0)[0]}
            rowState={rowState}
            sheetType={sheetType}
            onCrossNumber={() => {}}
            onLockRow={() => {}}
            onUnlockRow={() => {}}
          />
        </ThemeProvider>,
      ),
    );
  const group = () => document.querySelector('[role="group"]')!.getAttribute('aria-label');
  const button = (name: string) => document.querySelector(`button[aria-label="${name}"]`);

  it('names the row, and every cell with colour, number and whether it is crossed', () => {
    show('classic', { crossed: [5], isLocked: false });
    expect(group()).toBe(RED);
    expect(button(`${RED} 5`)?.getAttribute('aria-pressed')).toBe('true');
    expect(button(`${RED} 6`)?.getAttribute('aria-pressed')).toBe('false');
  });

  it('names a row of several colours by its number and its cells by their own colour', () => {
    show('gemixxt_a', { crossed: [], isLocked: false });
    expect(group()).toBe('games.qwixx.row_no');
    expect(button(`${RED} 2`)).not.toBeNull();
    expect(button('games.qwixx.yellow 6')).not.toBeNull();
  });

  it('tells the extra box apart from its number', () => {
    const cell = getSheetRows('double_sub', 0)[0].cells.find((c) => c.hasSubBox)!;
    show('double_sub', { crossed: [cell.number], subCrossed: [cell.number], isLocked: false });
    const extra = button(`${RED} ${cell.number}, games.qwixx.extra_box`);
    expect(extra?.getAttribute('aria-pressed')).toBe('true');
  });
});
