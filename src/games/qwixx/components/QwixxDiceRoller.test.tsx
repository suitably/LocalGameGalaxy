import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../lib/theme';
import { QwixxDiceRoller } from './QwixxDiceRoller';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) => [key, ...Object.values(o ?? {})].join(' '),
  }),
}));

it('every die has a name of its own and coloured dice a mark besides their colour (#1660)', () => {
  const html = renderToStaticMarkup(
    <ThemeProvider theme={appTheme}>
      <QwixxDiceRoller
        dice={{ white1: 3, white2: 3, red: 5, yellow: 5, green: 5, blue: 5 }}
        isRolling={false}
        onRoll={() => {}}
        onDieClick={() => {}}
        selectedDie="green"
      />
    </ThemeProvider>,
  );
  const dice = [...html.matchAll(/aria-pressed="(\w+)" aria-label="([^"]*die[^"]*)"/g)];
  expect(dice.map(([, pressed, name]) => [name, pressed])).toEqual([
    ['games.qwixx.die_white 1 3', 'false'],
    ['games.qwixx.die_white 2 3', 'false'],
    ['games.qwixx.die_colored games.qwixx.red 5', 'false'],
    ['games.qwixx.die_colored games.qwixx.yellow 5', 'false'],
    ['games.qwixx.die_colored games.qwixx.green 5', 'true'],
    ['games.qwixx.die_colored games.qwixx.blue 5', 'false'],
  ]);
  expect(html.match(/games\.qwixx\.die_mark\.\w+/g)).toHaveLength(4);
});
