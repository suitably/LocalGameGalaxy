// @vitest-environment happy-dom
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImposterStartOptions } from './hooks/useImposterSetupState';
import { piecePalette } from '../../lib/themeTokens';
import { ImposterGame } from './ImposterGame';

const header = vi.hoisted(() => ({ setMenuItems: () => {}, setHomeAction: () => {} }));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../modules/party', () => ({ useInvitePlayers: () => () => {} }));
vi.mock('./logic/dbSeeder', () => ({ seedImposterDatabase: () => Promise.resolve() }));
vi.mock('./logic/pickWordPair', () => ({
  pickWordPair: () => Promise.resolve({ word: 'SECRET', hint: 'CLUE' }),
}));
vi.mock('./components/GameSetup', () => ({
  GameSetup: ({ onStartGame }: { onStartGame: (o: ImposterStartOptions) => void }) => (
    <button onClick={() => onStartGame({ categories: [], imposterCount: 1, timerLength: 60 })}>
      setup
    </button>
  ),
}));
vi.mock('react-i18next', async (original) => {
  const t = (key: string, o?: object) => `${key} ${o ? Object.values(o).join(' ') : ''}`.trim();
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t, i18n: { language: 'en' } }),
  };
});

let root: Root;
const open = async () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(
      <ThemeProvider theme={createTheme({ palette: { piece: piecePalette } })}>
        <ImposterGame />
      </ThemeProvider>,
    ),
  );
};
const reload = async () => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  await open();
};
const text = () => document.body.textContent;
const press = (label: string) =>
  act(async () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click(),
  );
const tick = (seconds: number) => {
  for (let i = 0; i < seconds; i++) act(() => void vi.advanceTimersByTime(1000));
};
const readCard = async () => {
  await press('games.werewolf.reveal_role');
  await press('games.imposter.handover.understood');
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  await open();
  await press('setup');
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Imposter round after a reload', () => {
  it('waits behind a neutral screen, then goes on with the closed card of the same player', async () => {
    await readCard();
    const second = text();
    await press('games.werewolf.reveal_role');
    expect(text()).toMatch(/SECRET|CLUE/);
    await reload();
    expect(text()).toContain('common.savedRound.title');
    expect(text()).not.toMatch(/SECRET|CLUE|pass_to/);
    await press('common.savedRound.continue');
    expect(text()).toBe(second);
  });

  it('keeps the clock, which stands still until the round goes on', async () => {
    for (let i = 0; i < 3; i++) await readCard();
    tick(15);
    expect(text()).toContain('0:45');
    await reload();
    tick(20);
    await press('common.savedRound.continue');
    expect(text()).toContain('0:45');
    tick(5);
    await press('games.imposter.game.pause');
    await reload();
    await press('common.savedRound.continue');
    tick(5);
    expect(text()).toContain('0:40');
    await press('games.imposter.game.resume');
    tick(40);
    expect(text()).toContain('games.imposter.game.kick_title');
  });

  it('can be given up for a new round', async () => {
    await reload();
    await press('common.savedRound.new');
    expect(text()).toBe('setup');
    await reload();
    expect(text()).toBe('setup');
  });
});
