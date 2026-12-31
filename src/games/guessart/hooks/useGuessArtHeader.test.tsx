// @vitest-environment happy-dom
/**
 * The header of a running GuessArt game: the rules for every player (#2361), and in plain words
 * where the turn is played (#2448).
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { MenuItem } from '../../../context/headerLayoutContextCore';
import { localeT } from '../../../lib/testing/localeT';
import type { GuessArtGameRecord, GuessArtRound } from '../logic/types';
import { useGuessArtHeader } from './useGuessArtHeader';

const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setMenuItems: (items: unknown[]) => void (header.items = items),
  setHomeAction: () => {},
  setCustomHeaderActions: () => {},
}));
const stable = vi.hoisted(() => ({ t: (key: string) => key, i18n: { language: 'en' } }));
vi.mock('../../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('./useGuessArtHeaderTitle', () => ({
  useGuessArtHeaderTitle: () => ({ currentTurnName: 'Anna' }),
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => stable,
}));

const game = { id: 'g', players: [{ id: 'a', name: 'Anna' }] } as GuessArtGameRecord;
const round = { roundNumber: 1, status: 'drawing' } as GuessArtRound;

/** Opens the game, hands the header menu to `look` and closes it again. */
function withHeader(
  options: { isHost: boolean; isCurrentTurnLocal: boolean; onOpenRules?: () => void },
  look: (items: MenuItem[]) => void,
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const noop = () => {};
  const Game = () => {
    useGuessArtHeader({
      game,
      round,
      canToggleTurn: options.isHost,
      isTemporaryTurn: false,
      onToggleLocalRemote: noop,
      onExit: noop,
      onOpenHistory: noop,
      onEditGame: noop,
      onOpenRules: noop,
      onOpenShareLinks: noop,
      ...options,
    });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Game />));
  look(header.items as MenuItem[]);
  act(() => root.unmount());
  vi.unstubAllGlobals();
}

it.each([true, false])('offers the rules in a running game (host: %s)', (isHost) => {
  const onOpenRules = vi.fn();
  withHeader({ isHost, isCurrentTurnLocal: true, onOpenRules }, (items) =>
    items.find((item) => item.label === 'common.how_to_play')!.action(),
  );
  expect(onOpenRules).toHaveBeenCalledOnce();
});

it.each([
  ['de', true, 'Anna spielt am eigenen Handy', 'Spiel-Link teilen'],
  ['de', false, 'Hier als Anna spielen', 'Spiel-Link teilen'],
  ['en', true, 'Anna plays on their own phone', 'Share game link'],
  ['en', false, 'Play here as Anna', 'Share game link'],
] as const)('says where the turn goes (%s, here: %s)', (lang, isCurrentTurnLocal, move, share) => {
  const { t } = stable;
  stable.t = localeT(lang);
  withHeader({ isHost: true, isCurrentTurnLocal }, (items) =>
    expect(items.map((item) => item.label)).toEqual(expect.arrayContaining([move, share])),
  );
  stable.t = t;
});
