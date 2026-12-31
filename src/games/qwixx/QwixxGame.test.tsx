// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../lib/theme';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { createInitialSheet } from './logic/qwixxReducer';
import type { PlayerSheet } from './logic/types';
import { QwixxGame } from './QwixxGame';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key } }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../modules/party', () => ({ useInvitePlayers: () => () => {} }));
vi.mock('./useQwixxHeaderActions', () => ({ useQwixxHeaderActions: () => {} }));
vi.mock('./components/QwixxSheet', () => ({
  QwixxSheet: (p: { onAddMiss: () => void; onRemoveMiss: () => void }) => (
    <>
      <button onClick={p.onAddMiss}>miss</button>
      <button onClick={p.onRemoveMiss}>take back</button>
    </>
  ),
}));

const LAST_ROLL = 'games.qwixx.local_last_roll';
const SHOW = 'games.qwixx.local_show_result';
const OVER = 'games.qwixx.room_game_over';
const FINISHED = 'common.passAndPlay.switchFrom';

const sheet = (name: string, part: Partial<PlayerSheet> = {}): PlayerSheet => ({
  ...createInitialSheet(name, 'classic'),
  ...part,
});

describe('QwixxGame on one device', () => {
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  const text = () => document.body.textContent;
  const show = (sheets: PlayerSheet[]) => {
    storage.setJson(STORAGE_KEYS.QWIXX_MY_SHEET, sheets[0]);
    if (sheets.length > 1)
      storage.setJson(STORAGE_KEYS.QWIXX_LOCAL_TABLE, { sheets, activeIndex: 0 });
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <QwixxGame />
        </ThemeProvider>,
      ),
    );
  };
  const tap = (label: string) =>
    act(() => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
      if (!button) throw new Error(`no button "${label}"`);
      button.click();
    });

  it('announces the last roll, then ranks the players; a tie shares the place (#2461)', () => {
    const crossed = { red: { crossed: [2, 3], isLocked: false } };
    show([sheet('Anna', { misses: 3 }), sheet('Ben', crossed), sheet('Cleo', crossed)]);
    expect(text()).not.toContain(LAST_ROLL);
    tap('miss');
    expect(text()).toContain(LAST_ROLL);
    expect(text()).toContain(FINISHED);
    expect(text()).not.toContain(OVER);
    tap(SHOW);
    expect(text()).toContain(`${OVER}1. Ben31. Cleo33. Anna-20games.qwixx.new_game`);
    expect(text()).not.toContain(LAST_ROLL);
    expect(text()).not.toContain(FINISHED);
  });

  it('goes on when the closing entry is taken back, and asks again at the next end', () => {
    show([sheet('Anna', { misses: 4 }), sheet('Ben')]);
    tap(SHOW);
    tap('take back');
    expect(text()).not.toContain(OVER);
    expect(text()).not.toContain(LAST_ROLL);
    expect(text()).toContain(FINISHED);
    tap('miss');
    expect(text()).toContain(LAST_ROLL);
    expect(text()).not.toContain(OVER);
  });

  it('starts empty sheets for everyone from the ranking', () => {
    show([sheet('Anna', { misses: 4 }), sheet('Ben', { misses: 1 })]);
    tap(SHOW);
    tap('games.qwixx.new_game');
    expect(text()).not.toContain(OVER);
    expect(text()).toContain('Anna · 0');
    expect(text()).toContain('Ben · 0');
  });

  it('leaves a single sheet as it is', () => {
    show([sheet('Anna', { misses: 3 })]);
    tap('miss');
    expect(text()).not.toContain(LAST_ROLL);
  });
});
