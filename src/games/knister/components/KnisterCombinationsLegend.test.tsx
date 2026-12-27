// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../lib/theme';
import { evaluateLine } from '../logic/knisterScoring';
import { KnisterCombinationsLegend } from './KnisterCombinationsLegend';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('lists every combination with the points a line really scores and a translated example', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme}>
        <KnisterCombinationsLegend open onClose={() => {}} />
      </ThemeProvider>,
    ),
  );
  const rows = [...document.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')].map((cell) => cell.textContent),
  );
  const lines = [
    [4, 4, 2, 6, 9],
    [3, 3, 5, 5, 9],
    [8, 8, 8, 2, 4],
    [9, 9, 9, 9, 2],
    [7, 7, 7, 2, 2],
    [5, 6, 7, 8, 9],
    [6, 6, 6, 6, 6],
    [8, 9, 10, 11, 12],
  ].map(evaluateLine);
  expect(rows).toEqual(
    lines.map(({ type, labelKey, points }) => [
      labelKey,
      `games.knister.combo_examples.${type}`,
      `+${points}`,
    ]),
  );
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
