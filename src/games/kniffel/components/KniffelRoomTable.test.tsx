// @vitest-environment happy-dom
/**
 * #2269: a guest's move counts only for the dice they saw. Real `RoomStatePeer`, reducer, dice panel
 * and sheet; the way to the host and back takes 300 ms each (simulated, no real broker).
 */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../lib/theme';
import { RoomStatePeer, type RoomTransport } from '../../../modules/room-game';
import {
  INITIAL_KNIFFEL_ROOM,
  kniffelRoomAllows,
  kniffelRoomReducer,
  type KniffelRoomAction,
  type KniffelRoomState,
} from '../logic/kniffelRoom';
import { KniffelRoomTable } from './KniffelRoomTable';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../lib/defaultPlayerName', () => ({ defaultPlayerName: (n: number) => `P${n}` }));
let reducedMotion = false;
vi.mock('../../../hooks/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => reducedMotion,
}));

const ONE_WAY_MS = 300;
type Peer = RoomStatePeer<KniffelRoomState, KniffelRoomAction>;

describe('a guest plays Five Dice over a slow connection', () => {
  let root: Root;
  let host: Peer;
  let guest: Peer;
  let show: () => void = () => {};
  /** Messages are lost while this is set. */
  let offline = false;

  const listeners = new Set<(msg: unknown) => void>();
  const transport: RoomTransport = {
    publish: (_channel, msg) => {
      if (offline) return;
      const sent = structuredClone(msg);
      setTimeout(() => listeners.forEach((fn) => fn(sent)), ONE_WAY_MS);
    },
    subscribe: (_channel, fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
  const join = (playerId: string, isHost: boolean): Peer => {
    const peer: Peer = new RoomStatePeer({
      transport,
      channel: 'kniffel_R1',
      playerId,
      isHost,
      reducer: kniffelRoomReducer,
      authorize: kniffelRoomAllows,
      initialState: INITIAL_KNIFFEL_ROOM,
      onChange: () => show(),
    });
    peer.start();
    return peer;
  };

  function GuestPhone() {
    const [, setShown] = useState({});
    show = () => setShown({});
    const { state } = guest.current;
    const canAct = !state.isGameOver && state.players[state.activePlayerIndex]?.id === 'b';
    return <KniffelRoomTable state={state} dispatch={(a) => guest.dispatch(a)} canAct={canAct} />;
  }

  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const target = (name: string) =>
    document.querySelector<HTMLElement>(`[data-room-target="kniffel.${name}"]`)!;
  const rollButton = () => target('roll') as HTMLButtonElement;
  const box = (category: string) => target(`score.${category}.1`) as HTMLButtonElement;
  const tapRoll = () => act(() => rollButton().click());
  const tapDie = (index: number) =>
    act(() => (target(`die.${index}`).firstElementChild as HTMLElement).click());
  const tapBox = (category: string) => act(() => box(category).click());
  const dialogButton = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
      (b) => b.textContent === label,
    );
  /** Taps a button of the score dialog, if it is there. */
  const tapInDialog = (label: string) => act(() => dialogButton(label)?.click());
  /** The dice the guest's next rolls show, one after the other. */
  const nextDice = (...dice: number[]) => {
    const random = vi.spyOn(Math, 'random');
    for (const d of dice) random.mockReturnValueOnce((d - 0.5) / 6);
  };
  const table = () => host.current.state;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    reducedMotion = false;
    offline = false;
    listeners.clear();
    host = join('a', true);
    guest = join('b', false);
    host.dispatch({
      type: 'START',
      hostId: 'a',
      players: [
        { id: 'a', name: 'Anna' },
        { id: 'b', name: 'Ben' },
      ],
    });
    host.dispatch({ type: 'ROLL', dice: [2, 2, 2, 2, 3] });
    host.dispatch({ type: 'SCORE', category: 'twos', score: 8 });
    root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <GuestPhone />
        </ThemeProvider>,
      ),
    );
    wait(1000);
    expect(guest.current.state.activePlayerIndex).toBe(1);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.stop();
    guest.stop();
    show = () => {};
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('a second tap on the roll button does not use up a throw', () => {
    tapRoll();
    wait(500);
    tapRoll();
    wait(2000);
    expect(table().rollCount).toBe(1);
  });

  it('a double tap without the animation is one throw', () => {
    reducedMotion = true;
    act(() => show());
    tapRoll();
    tapRoll();
    wait(2000);
    expect(table().rollCount).toBe(1);
  });

  it('a box is not struck for dice the player has not seen', () => {
    nextDice(1, 1, 2, 3, 5, 6, 6, 6, 6, 6);
    tapRoll();
    wait(2000);
    expect(table().dice).toEqual([1, 1, 2, 3, 5]);
    tapRoll();
    wait(100);
    tapBox('sixes');
    wait(300);
    tapBox('sixes');
    tapInDialog('games.kniffel.strike');
    wait(2000);
    expect(table()).toMatchObject({ dice: [6, 6, 6, 6, 6], activePlayerIndex: 1, rollCount: 2 });
    expect(table().players[1].scores.sixes).toBeNull();
  });

  it('a die is not held for a value the player has not seen', () => {
    nextDice(6, 1, 2, 3, 5, 1, 1, 2, 3, 5);
    tapRoll();
    wait(2000);
    tapRoll();
    wait(500);
    tapDie(0);
    wait(2000);
    expect(table()).toMatchObject({ dice: [1, 1, 2, 3, 5], rollCount: 2 });
    expect(table().heldDice).toEqual([false, false, false, false, false]);
  });

  it('rolls, holds several dice in a row and scores at normal speed', () => {
    nextDice(6, 6, 1, 2, 6, 6, 6);
    tapRoll();
    wait(1000);
    for (const die of [0, 1, 4]) {
      tapDie(die);
      wait(100);
    }
    wait(1000);
    expect(table().heldDice).toEqual([true, true, false, false, true]);
    tapRoll();
    wait(1000);
    expect(table()).toMatchObject({ dice: [6, 6, 6, 6, 6], rollCount: 2 });
    tapBox('sixes');
    tapInDialog('games.kniffel.score_points');
    wait(1000);
    expect(table().players[1].scores.sixes).toBe(30);
    expect(table().activePlayerIndex).toBe(0);
  });

  it('a die let go just before the roll is rolled too', () => {
    nextDice(6, 6, 1, 2, 3, 1, 1, 1, 1, 1);
    tapRoll();
    wait(1000);
    tapDie(0);
    wait(1000);
    tapDie(0);
    tapRoll(); // the host has not let go of the die yet
    wait(700);
    tapRoll();
    wait(1000);
    expect(table()).toMatchObject({ dice: [1, 1, 1, 1, 1], rollCount: 2 });
  });

  it('a lost roll locks the game for a few seconds only', () => {
    offline = true;
    tapRoll();
    wait(1000);
    offline = false;
    expect(rollButton().getAttribute('aria-disabled')).toBe('true');
    wait(5000);
    expect(rollButton().getAttribute('aria-disabled')).toBe('false');
    tapRoll();
    wait(1000);
    expect(table().rollCount).toBe(1);
  });

  it('the score question closes when the dice change under it', () => {
    tapRoll();
    wait(1000);
    tapBox('sixes');
    expect(dialogButton('games.kniffel.strike')).toBeDefined();
    // Somebody Ben allowed to help him rolls on another phone.
    const dice = [6, 6, 6, 6, 6];
    guest.dispatch({ type: 'ROLL', dice });
    wait(2000);
    expect(table().dice).toEqual(dice);
    expect(dialogButton('games.kniffel.strike')).toBeUndefined();
  });
});
