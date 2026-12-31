// @vitest-environment happy-dom
/** Who won can be read for every winner in both colour schemes (#1653, DESIGN.md §2.2). */
import { act } from 'react';
import i18next from 'i18next';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme, getContrastRatio } from '@mui/material/styles';
import { afterEach, describe, expect, it, vi } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import { appTheme } from '../../../lib/theme';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
import type { GameState } from '../logic/types';
import { GameOver } from './GameOver';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const texts = i18next.createInstance();
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: texts.t }),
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

const camps = {
  de: {
    WEREWOLVES: 'Die Werwölfe gewinnen!',
    VILLAGERS: 'Das Dorf gewinnt!',
    LOVERS: 'Das Liebespaar gewinnt!',
    NOBODY: 'Niemand hat überlebt.',
  },
  en: {
    WEREWOLVES: 'The werewolves win!',
    VILLAGERS: 'The village wins!',
    LOVERS: 'The lovers win!',
    NOBODY: 'Nobody survived.',
  },
};

/** One sentence per winner; a single role is named as in the role editor (#2445, #2356). */
describe.each(['de', 'en'] as const)('in %s', (lng) => {
  const customRoles = DEFAULT_ROLES.map((r) => ({ ...r, name: `X ${r.id}` }));
  it.each(WINNERS)('%s', async (winner) => {
    await texts.init({
      lng,
      resources: { de: { translation: de }, en: { translation: en } },
      interpolation: { escapeValue: false },
    });
    root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root!.render(<GameOver winner={winner} customRoles={customRoles} />));
    const wins = lng === 'de' ? 'gewinnt!' : 'wins!';
    const sentence = (camps[lng] as Partial<Record<typeof winner, string>>)[winner];
    const card = document.querySelector('.MuiPaper-root')!;
    expect(card.textContent).toBe(sentence ?? `X ${winner} ${wins}`);
  });
});
