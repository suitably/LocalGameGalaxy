// @vitest-environment happy-dom
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { piecePalette } from '../../lib/themeTokens';
import { WhisperwordGame } from './WhisperwordGame';

const header = vi.hoisted(() => ({ setMenuItems: () => {}, setHomeAction: () => {} }));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('./logic/words', () => ({ wordsFor: () => ['SECRET', 'SECRET2', 'SECRET3'] }));
vi.mock('react-i18next', async (original) => {
  const t = (key: string, o?: object) => `${key} ${o ? Object.values(o).join(' ') : ''}`.trim();
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t, i18n: { language: 'en' } }),
  };
});

let root: Root;
const open = () => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <ThemeProvider theme={createTheme({ palette: { piece: piecePalette } })}>
        <WhisperwordGame />
      </ThemeProvider>,
    ),
  );
};
const reload = () => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  open();
};
const text = () => document.body.textContent;
const press = (label: string) =>
  act(() =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label))!.click(),
  );
const tick = (seconds: number) => {
  for (let i = 0; i < seconds; i++) act(() => void vi.advanceTimersByTime(1000));
};
/** Reloads with the saved clock at `left`: every second played is a render of the whole game. */
const reloadWithClockAt = (left: number) => {
  const round = storage.getJson<object>(STORAGE_KEYS.WHISPERWORD_ROUND, {});
  storage.setJson(STORAGE_KEYS.WHISPERWORD_ROUND, { ...round, clock: { left, paused: false } });
  reload();
};
const toQuestions = () => {
  press('games.whisperword.show');
  press('SECRET');
  for (let i = 0; i < 3; i++) {
    press('games.whisperword.show');
    press('games.whisperword.reveal.hide');
  }
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  open();
  press('common.start');
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Whisperword round after a reload', () => {
  it('shows no word until somebody continues, then the closed card', () => {
    const closed = text();
    press('games.whisperword.show');
    expect(text()).toContain('SECRET');
    reload();
    expect(text()).toContain('common.savedRound.title');
    expect(text()).not.toContain('SECRET');
    press('common.savedRound.continue');
    expect(text()).toBe(closed);
  });

  it('keeps the answers and the clock, which stands still meanwhile', () => {
    toQuestions();
    tick(10);
    press('games.whisperword.questions.yes');
    const before = text();
    expect(before).toContain('3:50');
    reload();
    tick(30);
    press('common.savedRound.continue');
    expect(text()).toBe(before);
    tick(1);
    expect(text()).toContain('3:49');
  });

  it('ends the round when the time is up, not a second earlier', () => {
    toQuestions();
    reloadWithClockAt(3);
    press('common.savedRound.continue');
    tick(2);
    expect(text()).toContain('0:01');
    expect(text()).not.toContain('games.whisperword.accuse.title_time');
    tick(1);
    expect(text()).toContain('games.whisperword.accuse.title_time');
  });

  it('can be given up for a new round', () => {
    reload();
    press('common.savedRound.new');
    reload();
    expect(text()).toContain('common.start');
  });
});
