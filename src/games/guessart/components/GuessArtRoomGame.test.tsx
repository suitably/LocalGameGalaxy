// @vitest-environment happy-dom
/** GuessArt in a party room: what the header and the waiting screen tell each player (#1373). */
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../../context/HeaderLayoutContext';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';
import {
  guessArtRoomReducer,
  initialGuessArtRoom,
  type GuessArtRoomAction,
  type GuessArtRoomState,
} from '../logic/guessartRoom';
import { GuessArtRoomGame } from './GuessArtRoomGame';
import { WaitingForDrawerView } from './WaitingForDrawerView';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const room = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const stable = vi.hoisted(() => ({
  t: (key: string, values?: object) => [key, ...Object.values(values ?? {})].join('|'),
  i18n: { language: 'en' },
  navigate: () => {},
}));
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => stable,
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => stable.navigate }));
vi.mock('../../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../../modules/party', () => ({
  InvitePlayersButton: () => null,
  PartyRoomConnecting: () => null,
  PartyRoomNotices: () => null,
  SkipAwayPlayers: () => null,
  useFollowPartyLobby: () => {},
}));
vi.mock('../../../modules/drawing', () => ({
  DraftedDrawingCanvas: ({ draft }: { draft: { gameId: string } }) => (
    <div>CANVAS {draft.gameId}</div>
  ),
  ExcalidrawViewer: () => null,
}));
vi.mock('../../../components/push/PushNotificationBanner', () => ({
  PushNotificationBanner: () => <div>PUSH-QUESTION</div>,
}));
vi.mock('../hooks/useGuessArtRoom', () => ({ useGuessArtRoom: () => room.current }));

const START: GuessArtRoomAction = {
  type: 'start',
  players: ['Anna', 'Ben', 'Cleo'].map((name) => ({ id: name.toLowerCase(), name })),
  language: 'en',
  manual: false,
};
const PICK: GuessArtRoomAction = {
  type: 'selectWord',
  payload: { word: 'Penguin' },
  language: 'en',
};
const DRAWN: GuessArtRoomAction = { type: 'submitDrawing', canvasData: '{}' };

let root: Root | null = null;
const Header = () => <header>{useHeaderLayout().customHeaderTitle}</header>;

/** The room as `myId` sees it after the host applied `actions` (Anna draws, Ben guesses). */
function show(myId: string, ...actions: GuessArtRoomAction[]) {
  const state = actions.reduce<GuessArtRoomState>(guessArtRoomReducer, initialGuessArtRoom('anna'));
  const guessing = state.game?.status === 'guessing';
  room.current = {
    state,
    synced: true,
    myId,
    isHost: false,
    isDrawer: myId === 'anna' && !guessing,
    isGuesser: myId === 'ben' && guessing,
  };
  const host = document.createElement('div');
  root = createRoot(host);
  act(() =>
    root!.render(
      <ThemeProvider theme={createTheme()}>
        <HeaderLayoutProvider>
          <Header />
          <main>
            <GuessArtRoomGame roomId="ABCD" language="en" />
          </main>
        </HeaderLayoutProvider>
      </ThemeProvider>,
    ),
  );
  const text = (selector: string) => host.querySelector(selector)?.textContent ?? '';
  return { header: text('header'), page: text('main') };
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

it('shows the drawer the word in the header while they draw', () => {
  const { header, page } = show('anna', START, PICK);
  expect(page).toContain('CANVAS');
  expect(header).toContain('Penguin');
});

it('keeps an unsent drawing for this game of this room: all rooms use one game id (#2199)', () => {
  const { page } = show('anna', START, PICK);
  const { game } = (room.current as { state: GuessArtRoomState }).state;
  expect(page).toContain(`ABCD:${game!.createdAt}`);
});

it.each(['ben', 'cleo', 'a spectator'])('never shows the word to %s', (who) => {
  for (const actions of [[PICK], [PICK, DRAWN]]) {
    const { header } = show(who, START, ...actions);
    expect(header).not.toContain('Penguin');
    act(() => root?.unmount());
  }
});

it.each([[[]], [[PICK]], [[PICK, DRAWN]]])(
  'tells the others the round, who draws and who guesses',
  (actions) => {
    const { header } = show('cleo', START, ...actions);
    expect(header).toContain('guessart.headerDraws|Anna');
    expect(header).toContain('guessart.headerGuesses|Ben');
    expect(header).toMatch(/1/);
  },
);

it('says whether the drawer still chooses a word or draws', () => {
  const choosing = show('ben', START).page;
  expect(choosing).toContain('guessart.spectatorChoosing|Anna');
  expect(choosing).not.toContain('guessart.spectatorDrawing');
  act(() => root?.unmount());
  const drawing = show('ben', START, PICK).page;
  expect(drawing).toContain('guessart.spectatorDrawing|Anna');
  expect(drawing).not.toContain('guessart.spectatorChoosing');
});

it('tells the guesser that their own round comes next, and the others who guesses', () => {
  expect(show('ben', START, PICK).page).toContain('waitingForDrawerDescLocalGuesser');
  act(() => root?.unmount());
  expect(show('cleo', START, PICK).page).toContain('waitingForDrawerDescSpectator');
});

it('asks nobody in the room about notifications', () => {
  for (const actions of [[], [PICK]]) {
    expect(show('ben', START, ...actions).page).not.toContain('PUSH-QUESTION');
    act(() => root?.unmount());
  }
});

it('still offers notifications in a game over days', () => {
  const { game, round } = guessArtRoomReducer(initialGuessArtRoom('anna'), START);
  const host = document.createElement('div');
  root = createRoot(host);
  act(() => root!.render(<WaitingForDrawerView game={game!} round={round!} />));
  expect(host.textContent).toContain('PUSH-QUESTION');
});
