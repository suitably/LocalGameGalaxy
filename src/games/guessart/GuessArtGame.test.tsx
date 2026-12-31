// @vitest-environment happy-dom
/** The rules stay in the header of GuessArt's start page, also after a game was left (#2361). */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../context/HeaderLayoutContext';
import { useHeaderLayout, type MenuItem } from '../../context/headerLayoutContextCore';
import { useGuessArtHeader } from './hooks/useGuessArtHeader';
import { GuessArtGame } from './GuessArtGame';

const stable = vi.hoisted(() => ({ t: (key: string) => key, i18n: { language: 'en' } }));
const running = vi.hoisted(() => ({
  game: { id: 'g', name: 'Friday', players: [{ id: 'a', name: 'Anna' }] },
  round: { roundNumber: 1, status: 'drawing' },
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => stable,
}));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('./hooks/useGuessArtHeaderTitle', () => ({
  useGuessArtHeaderTitle: () => ({ currentTurnName: 'Anna' }),
}));
vi.mock('./hooks/useGuessArtLobby', () => ({
  useGuessArtLobby: () => ({ activeGames: [], loadActiveGames: () => {} }),
}));
vi.mock('./hooks/useGuessArtGame', () => ({
  useGuessArtGame: (id: string | null) => (id ? running : { game: null, round: null }),
}));
vi.mock('./hooks/useGuessArtJoinLink', () => ({ useGuessArtJoinLink: () => null }));
vi.mock('./hooks/useGuessArtTurnSeat', () => ({
  useGuessArtTurnSeat: () => ({ isHost: true, localPlayerIds: [], triggerLocalUpdate: () => {} }),
}));
vi.mock('./components/GameSetup', () => ({
  GameSetup: ({ onResumeGame }: { onResumeGame: (id: string) => void }) => (
    <button onClick={() => onResumeGame('g')}>resume</button>
  ),
}));
vi.mock('./components/GuessArtDialogs', () => ({
  GuessArtDialogs: ({ infoOpen }: { infoOpen: boolean }) => (infoOpen ? <p>RULES</p> : null),
}));
vi.mock('./components/GuessArtSessionView', () => ({
  GuessArtSessionView: (props: Parameters<typeof useGuessArtHeader>[0]) => {
    useGuessArtHeader({ ...props, isHost: true });
    return <p>PLAYING</p>;
  },
}));

it('has the rules on the start page again after a running game is left', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no network')));
  let items: MenuItem[] = [];
  let back: (() => void) | null = null;
  const Header = () => {
    const header = useHeaderLayout();
    items = header.menuItems;
    back = header.homeAction;
    return null;
  };
  const page = document.body.appendChild(document.createElement('div'));
  const root = createRoot(page);
  await act(async () =>
    root.render(
      <HeaderLayoutProvider>
        <Header />
        <GuessArtGame />
      </HeaderLayoutProvider>,
    ),
  );
  const labels = () => items.map((item) => item.label);
  expect(labels()).toEqual(['common.how_to_play']);

  await act(async () => page.querySelector('button')!.click());
  expect(page.textContent).toContain('PLAYING');
  expect(labels()).toContain('guessart.viewHistory');
  expect(labels()).toContain('common.how_to_play');

  await act(async () => back!());
  expect(page.textContent).toContain('resume');
  expect(labels()).toEqual(['common.how_to_play']);
  await act(async () => items[0].action());
  expect(page.textContent).toContain('RULES');

  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
