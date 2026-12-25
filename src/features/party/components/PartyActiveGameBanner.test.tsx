// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PartyPlayer } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { otherPlayerNames } from '../logic/lobbyPlayers';
import { PartyActiveGameBanner } from './PartyActiveGameBanner';

vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => () => {},
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: { names?: string }) => `${key}${o?.names ? ` ${o.names}` : ''}`,
    i18n: { language: 'en' },
  }),
}));

const player = (id: string, name: string, extra = {}) => ({ id, name, ...extra }) as PartyPlayer;

describe('PartyActiveGameBanner', () => {
  let root: Root;
  const end = vi.fn();

  const show = (players: PartyPlayer[]) => {
    const lobby = {
      roomState: { status: 'in_game', activeGame: 'knister', players },
      findGameRoute: () => '/games/knister',
      handleReturnToLobby: end,
      amIHost: true,
      otherNames: otherPlayerNames(players, 'me', (id) => id === 'away'),
    } as unknown as PartyLobbyController;
    act(() => root.render(<PartyActiveGameBanner lobby={lobby} />));
  };
  const buttons = () => [...document.querySelectorAll('button')];
  const press = (label: string) =>
    act(() =>
      buttons()
        .find((b) => b.textContent === label)!
        .click(),
    );

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    end.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('ends the game for everyone only after the question', () => {
    show([
      player('me', 'Host'),
      player('a', 'Anna'),
      player('b', 'Ben'),
      player('w', 'Watcher', { spectator: true }),
      player('away', 'Cleo'),
    ]);
    press('party.endGameForEveryone');
    expect(end).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('party.confirmEndGameNames Anna and Ben');
    press('party.endGameBtn');
    expect(end).toHaveBeenCalledOnce();
  });

  it('offers to go on with the game first', () => {
    show([player('me', 'Host')]);
    expect(buttons().map((b) => b.textContent)).toEqual([
      'party.rejoinGame',
      'party.endGameForEveryone',
    ]);
    press('party.endGameForEveryone');
    expect(document.body.textContent).toContain('party.confirmEndGameDesc');
    press('common.cancel');
    expect(end).not.toHaveBeenCalled();
  });
});
