// @vitest-environment happy-dom
/** Who won can be read for every winner in both colour schemes (#1653, DESIGN.md §2.2). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme, getContrastRatio } from '@mui/material/styles';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appTheme } from '../../../lib/theme';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
import type { GameState } from '../logic/types';
import { GameOver } from './GameOver';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: { winner?: string }) => (o?.winner ? `${key} ${o.winner}` : key),
  }),
}));

const WINNERS: NonNullable<GameState['winner']>[] = [
  'VILLAGERS',
  'WEREWOLVES',
  'WHITE_WEREWOLF',
  'LOVERS',
  'ANGEL',
  'RIPPER',
  'SURVIVOR',
  'PYROMANIAC',
  'EASTER_BUNNY',
  'NOBODY',
];

const { colorSchemes: schemes } = appTheme as typeof appTheme & {
  colorSchemes: Record<string, { palette: typeof appTheme.palette }>;
};

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

describe.each(['light', 'dark'] as const)('%s', (scheme) => {
  const palette = schemes[scheme].palette;
  it.each(WINNERS)('%s', (winner) => {
    root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() =>
      root!.render(
        <ThemeProvider theme={createTheme({ palette })}>
          <GameOver winner={winner} />
        </ThemeProvider>,
      ),
    );
    const card = getComputedStyle(document.querySelector('.MuiPaper-root')!);
    expect(getContrastRatio(card.color, card.backgroundColor)).toBeGreaterThanOrEqual(4.5);
    const title = getComputedStyle(document.querySelector('.MuiTypography-h3')!);
    expect(getContrastRatio(title.color, palette.background.default)).toBeGreaterThanOrEqual(4.5);
  });
});

/** Every built-in role was renamed; the two camps are no single role and keep their label. */
it.each(WINNERS)('%s is named as in the role editor (#2356)', (winner) => {
  const customRoles = DEFAULT_ROLES.map((r) => ({ ...r, name: `My ${r.id}` }));
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root!.render(<GameOver winner={winner} customRoles={customRoles} />));
  const kept: Partial<Record<typeof winner, string>> = {
    WEREWOLVES: 'games.werewolf.roles.WEREWOLF',
    VILLAGERS: 'games.werewolf.roles.VILLAGER',
    LOVERS: 'games.werewolf.ui.lovers.label',
    NOBODY: 'games.werewolf.winner_nobody',
  };
  const card = document.querySelector('.MuiPaper-root')!;
  expect(card.textContent).toBe(`games.werewolf.winner_label ${kept[winner] ?? `My ${winner}`}`);
});
