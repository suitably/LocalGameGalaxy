// @vitest-environment happy-dom
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImposterStartOptions } from './hooks/useImposterSetupState';
import { STORAGE_KEYS } from '../../lib/storage';
import { piecePalette } from '../../lib/themeTokens';
import { ImposterGame } from './ImposterGame';

const header = vi.hoisted(() => ({ setMenuItems: () => {}, setHomeAction: () => {} }));
const setup = vi.hoisted(() => ({ categories: [], imposterCount: 1, timerLength: 60 }));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../modules/party', () => ({ useInvitePlayers: () => () => {} }));
const seed = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('./logic/dbSeeder', () => ({ seedImposterDatabase: seed }));
vi.mock('./logic/pickWordPair', () => ({
  pickWordPair: () => Promise.resolve({ word: 'SECRET', hint: 'CLUE' }),
}));
vi.mock('./components/GameSetup', () => ({
  GameSetup: ({ onStartGame }: { onStartGame: (o: ImposterStartOptions) => void }) => (
    <button onClick={() => onStartGame({ ...setup })}>setup</button>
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
  localStorage.setItem(STORAGE_KEYS.IMPOSTER_SEEN_INFO, 'true');
  setup.imposterCount = 1;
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

/** Reads every card and goes to the vote; returns who got the hint instead of the word. */
const playToVote = async () => {
  const imposters: string[] = [];
  const innocents: string[] = [];
  for (let i = 0; i < 3; i++) {
    const name = text()!.match(/pass_to (.+?)games\./)![1];
    await press('games.werewolf.reveal_role');
    (text()!.includes('you_are_imposter') ? imposters : innocents).push(name);
    await press('games.imposter.handover.understood');
  }
  tick(60);
  return { imposters, innocents };
};
const vote = (name: string) =>
  act(async () =>
    [...document.querySelectorAll<HTMLElement>('[role="button"]')]
      .find((b) => b.textContent === name)!
      .click(),
  );

describe('the end of an Imposter round on one device (#1376)', () => {
  it('names the imposter and the word when the wrong person was suspected', async () => {
    const { imposters, innocents } = await playToVote();
    await vote(innocents[0]);
    expect(text()).toContain('games.imposter.result.imposters_win');
    expect(text()).toContain(`games.imposter.result.imposter_was 1 ${imposters[0]}`);
    expect(text()).toContain('games.imposter.result.word_was SECRET CLUE');
  });

  it('names the imposter once and the word when the group was right', async () => {
    const { imposters } = await playToVote();
    await vote(imposters[0]);
    expect(text()).toContain('games.imposter.result.innocents_win');
    expect(text()!.split(imposters[0])).toHaveLength(2);
    expect(text()).toContain('games.imposter.result.word_was SECRET CLUE');
  });

  it('names all imposters, also when one of them was caught', async () => {
    await playToVote();
    await vote('Player 1');
    await press('games.imposter.result.change_setup');
    setup.imposterCount = 2;
    await press('setup');
    const { imposters } = await playToVote();
    await vote(imposters[1]);
    expect(text()).toContain(
      `games.imposter.result.imposter_was 2 ${imposters[0]} and ${imposters[1]}`,
    );
  });

  it('starts the next round at once with the players and settings of the last one', async () => {
    // Another game changes the shared player list while the round waits.
    localStorage.setItem(
      STORAGE_KEYS.LOCAL_ROSTER,
      JSON.stringify(['Xena', 'Yves', 'Zoe', 'Wim'].map((name) => ({ name }))),
    );
    await reload();
    await press('common.savedRound.continue');
    const first = await playToVote();
    const everybody = [...first.imposters, ...first.innocents].sort();
    await vote(first.innocents[0]);
    await press('games.imposter.result.next_round');
    expect(text()).toContain('games.imposter.handover.pass_to');
    expect(text()).not.toMatch(/SECRET|CLUE/);
    const next = await playToVote();
    expect(next.imposters).toHaveLength(1);
    expect([...next.imposters, ...next.innocents].sort()).toEqual(everybody);
    expect(text()).toContain('games.imposter.game.kick_title');
  });
});

describe('Imposter rules', () => {
  it('open on the first visit and not again after closing', async () => {
    localStorage.clear();
    await reload();
    expect(text()).toContain('games.imposter.info.title');
    const close = document.querySelector<HTMLButtonElement>('[role="dialog"] button')!;
    await act(async () => close.click());
    expect(localStorage.getItem(STORAGE_KEYS.IMPOSTER_SEEN_INFO)).toBe('true');
    await reload();
    expect(text()).not.toContain('games.imposter.info.title');
  });
});

describe('Imposter without a word database', () => {
  it('shows an error with a retry instead of the spinner', async () => {
    localStorage.clear();
    seed.mockRejectedValueOnce(new Error('blocked'));
    await reload();
    expect(text()).toContain('games.imposter.db_error');
    await press('common.retry');
    expect(text()).toContain('setup');
    expect(text()).not.toContain('games.imposter.db_error');
  });
});
