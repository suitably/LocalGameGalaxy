// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { appTheme } from '../../lib/theme';
import { createEmptyScores, INITIAL_KNIFFEL_STATE, kniffelReducer } from './logic/kniffelReducer';
import type { KniffelScores, KniffelState } from './logic/types';
import { KniffelGame } from './KniffelGame';

const header = vi.hoisted(() => ({ canUndo: false, onUndo: () => {} }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key } }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../modules/party', () => ({ useInvitePlayers: () => () => {} }));
vi.mock('./useKniffelHeaderActions', () => ({
  useKniffelHeaderActions: (actions: typeof header) => Object.assign(header, actions),
}));

/** One player, only Chance is open. */
const almostDone = (): KniffelState => {
  const scores = Object.fromEntries(
    Object.keys(createEmptyScores()).map((k) => [k, k === 'chance' ? null : 0]),
  ) as unknown as KniffelScores;
  return { ...INITIAL_KNIFFEL_STATE, players: [{ id: 'a', name: 'Anna', scores }] };
};

describe('KniffelGame', () => {
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    storage.remove(STORAGE_KEYS.KNIFFEL_CURRENT_GAME);
    vi.unstubAllGlobals();
  });

  it('takes back the last entry of a finished game (#1677)', () => {
    const over = kniffelReducer(almostDone(), {
      type: 'SCORE_CATEGORY',
      category: 'chance',
      score: 99,
    });
    expect(over.isGameOver).toBe(true);
    storage.setJson(STORAGE_KEYS.KNIFFEL_CURRENT_GAME, over);
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <KniffelGame />
        </ThemeProvider>,
      ),
    );
    expect(document.body.textContent).toContain('games.kniffel.game_over');
    expect(header.canUndo).toBe(true);
    act(() => header.onUndo());
    expect(document.body.textContent).not.toContain('games.kniffel.game_over');
    const saved = storage.getJson<KniffelState | null>(STORAGE_KEYS.KNIFFEL_CURRENT_GAME, null)!;
    expect(saved.players[0].scores.chance).toBeNull();
  });
});
