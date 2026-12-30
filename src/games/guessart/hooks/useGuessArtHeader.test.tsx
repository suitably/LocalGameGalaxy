// @vitest-environment happy-dom
/** The rules open from the header of a running GuessArt game, for every player (#2361). */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { MenuItem } from '../../../context/headerLayoutContextCore';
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

it.each([true, false])('offers the rules in a running game (host: %s)', (isHost) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const onOpenRules = vi.fn();
  const noop = () => {};
  const Game = () => {
    useGuessArtHeader({
      game,
      round,
      isHost,
      isCurrentTurnLocal: true,
      isTemporaryTurn: false,
      onToggleLocalRemote: noop,
      onExit: noop,
      onOpenHistory: noop,
      onEditGame: noop,
      onOpenRules,
      onOpenShareLinks: noop,
    });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Game />));
  (header.items as MenuItem[]).find((item) => item.label === 'common.how_to_play')!.action();
  expect(onOpenRules).toHaveBeenCalledOnce();
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
