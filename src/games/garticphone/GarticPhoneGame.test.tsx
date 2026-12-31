// @vitest-environment happy-dom
/** What each kind of round tells the player, and the waiting list after it (#1377). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import {
  addPlayerToGarticGame,
  createInitialGarticState,
  getPlayerTaskForRound,
  startGarticGame,
  submitPlayerGarticStep,
} from './garticEngine';
import { GarticPhoneGame } from './GarticPhoneGame';
import { emptyGarticState } from './logic/garticRoom';
import type { GarticGameState } from './types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const room = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const IDEAS = vi.hoisted(() => ['idea one', 'idea two']);
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, options?: { returnObjects?: boolean }) =>
      options?.returnObjects ? IDEAS : key,
  }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../modules/party', () => ({
  PartyRoomConnecting: ({ label, roomId }: { label: string; roomId: string }) => (
    <div data-connecting={roomId}>{label}</div>
  ),
  PartyRoomNotices: () => null,
  SkipAwayPlayers: () => null,
  useFollowPartyLobby: () => {},
}));
vi.mock('../../modules/drawing', () => ({
  SHORT_LANDSCAPE_MEDIA: '@media (orientation: landscape) and (max-height: 500px)',
  DraftedDrawingCanvas: ({ header, draft }: { header?: React.ReactNode; draft: object }) => (
    <div data-draft={JSON.stringify(draft)}>{header}</div>
  ),
  ExcalidrawViewer: () => null,
}));
vi.mock('./hooks/useGarticHeader', () => ({ useGarticHeader: () => null }));
vi.mock('./hooks/useGarticGameState', () => ({ useGarticGameState: () => room.current }));

const NAMES = { a: 'Anna', b: 'Ben', c: 'Bear' };
const ids = Object.keys(NAMES) as (keyof typeof NAMES)[];
const start = () =>
  createInitialGarticState(
    'a',
    'Anna',
    'ROOM',
    ids.map((id) => ({ id, name: NAMES[id] })),
  );
const submit = (state: GarticGameState, by: string[]) =>
  by.reduce((s, id) => submitPlayerGarticStep(s, id, `by ${id}`), state);

let root: Root | null = null;
/** What the page of player `me` gets from the room. */
function receive(state: GarticGameState, me: string) {
  const myPlayer = state.players.find((p) => p.id === me);
  room.current = {
    gameState: state,
    roomId: 'ROOM',
    myPlayerId: me,
    myPlayerName: myPlayer?.name ?? '',
    myPlayer,
    ...getPlayerTaskForRound(state, me),
  };
}
/** The page of player `me`. */
function show(state: GarticGameState, me = 'a'): HTMLElement {
  receive(state, me);
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root?.render(<GarticPhoneGame />));
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});

it('says that it connects until the first state arrives (#2210)', () => {
  const page = show(emptyGarticState('ROOM'), 'a');
  expect(page.querySelector('[data-connecting="ROOM"]')?.textContent).toBe('gartic.roomConnecting');
  expect(page.textContent).not.toContain('guessart.roundHeader');

  receive(start(), 'a');
  act(() => root?.render(<GarticPhoneGame />));
  expect(page.querySelector('[data-connecting]')).toBeNull();
  expect(page.textContent).toContain('guessart.roundHeader');
  expect(page.textContent).toContain('gartic.phasePrompt');
});

it('asks for a sentence in the first round', () => {
  const text = show(start()).textContent;
  expect(text).toContain('gartic.phasePrompt');
  expect(text).toContain('guessart.writeStartingPrompt');
});

it('asks for a drawing without naming whose sentence it is', () => {
  const text = show(submit(start(), ids)).textContent;
  expect(text).toContain('gartic.phaseDrawing');
  expect(text).toContain('guessart.secretWordOnlyYou');
  // Anna draws Bear's sentence.
  expect(text).toContain('by c');
  expect(text).not.toContain('Bear');
});

it('keeps an unsent drawing for this player and this game only (#2199)', () => {
  const now = vi.spyOn(Date, 'now');
  const draftOf = (playedAt: number, game: GarticGameState, me: string) => {
    now.mockReturnValue(playedAt);
    const draft = show(submit(game, ids), me)
      .querySelector('[data-draft]')
      ?.getAttribute('data-draft');
    act(() => root?.unmount());
    return draft;
  };
  const first = start();
  const annas = draftOf(1000, first, 'a');
  expect(annas).toBeTruthy();
  expect(draftOf(1000, first, 'a')).toBe(annas); // back from the lobby
  expect(draftOf(1000, first, 'b')).not.toBe(annas);
  expect(draftOf(2000, startGarticGame(first), 'a')).not.toBe(annas); // "Play again": same id
  now.mockRestore();
});

it('asks for a description in the third round, in the chip and above the field', () => {
  const page = show(submit(submit(start(), ids), ids));
  expect(page.textContent).toContain('gartic.phaseGuessing');
  expect(page.textContent).not.toContain('gartic.phaseDrawing');
  expect(page.querySelector('h2')?.textContent).toBe('gartic.describeHeading');
  const field = page.querySelector('input');
  expect(field?.placeholder).toBe('gartic.describePlaceholder');
  expect(field?.getAttribute('aria-labelledby')).toBe(page.querySelector('h2')?.id);
});

it.each([
  ['prompt', 0, 'gartic.playerWriting', 'gartic.phasePrompt'],
  ['drawing', 1, 'gartic.playerDrawing', 'gartic.phaseDrawing'],
  ['describing', 2, 'gartic.playerGuessing', 'gartic.phaseGuessing'],
])('who waits in the %s round reads what the others do', (_name, rounds, status, chip) => {
  let state = start();
  for (let i = 0; i < rounds; i++) state = submit(state, ids);
  const page = show(submit(state, ['a']));
  const rows = [...page.querySelectorAll('li')].map((row) => row.textContent);
  expect(rows[0]).toContain('gartic.playerDone');
  expect(rows[1]).toContain(status);
  expect(rows[2]).toContain(status);
  // The round is the same after handing in.
  expect(page.textContent).toContain(chip);
});

it('shows no task to who is not in the round', () => {
  expect(show(submit(start(), ids), 'late').textContent).not.toContain('gartic.phase');
});

it('gives another idea with every tap', () => {
  const page = show(start());
  const button = [...page.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('guessart.randomPrompt'),
  );
  const ideas = Array.from({ length: 12 }, () => {
    act(() => button?.click());
    return page.querySelector('textarea')?.value;
  });
  ideas.forEach((idea, i) => {
    expect(IDEAS).toContain(idea);
    expect(idea).not.toBe(ideas[i - 1]);
  });
});

it('keeps the typed sentence while the round starts for the others (#2176)', () => {
  const page = show(start());
  const field = page.querySelector('textarea')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      field,
      'A cat rides a bike',
    );
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // A late player joins the round, then another hands in.
  const joined = addPlayerToGarticGame(start(), {
    id: 'd',
    name: 'Dora',
    isHost: false,
    ready: true,
  });
  for (const state of [joined, submit(joined, ['b'])]) {
    receive(state, 'a');
    act(() => root?.render(<GarticPhoneGame />));
    expect(page.querySelector('textarea')).toBe(field);
    expect(field.value).toBe('A cat rides a bike');
    expect(page.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(false);
  }
});
