import { describe, expect, it } from 'vitest';
import { createMemoryTransport } from '../../../modules/room-game';
import { SealedRoomPeer } from '../../../modules/room-game/sealed';
import { loadFullDictionary } from './fullDictionary';
import {
  INITIAL_RACE_STATE,
  rankRace,
  wordleRaceAllows,
  wordleRaceReducer,
  wordleRaceView,
  type RaceAction,
  type RaceState,
  type RaceView,
} from './wordleRace';

const seats = [
  { id: 'a', name: 'Ann' },
  { id: 'b', name: 'Ben' },
];
const start = (state: RaceState = INITIAL_RACE_STATE, at = 1000) =>
  wordleRaceReducer(
    state,
    { type: 'START', hostId: 'a', players: seats, lang: 'en', target: 'APPLE' },
    at,
  );
const guess = (state: RaceState, playerId: string, word: string, at: number) =>
  wordleRaceReducer(state, { type: 'GUESS', playerId, guess: word }, at);

describe('wordle race', () => {
  it('keeps the roster in step only before the first round', () => {
    const lobby = wordleRaceReducer(
      INITIAL_RACE_STATE,
      { type: 'SETUP', hostId: 'a', players: seats },
      0,
    );
    expect(lobby.players.map((p) => p.id)).toEqual(['a', 'b']);
    expect(wordleRaceReducer(lobby, { type: 'SETUP', hostId: 'a', players: seats }, 0)).toBe(lobby);
    const playing = start(lobby);
    expect(wordleRaceReducer(playing, { type: 'SETUP', hostId: 'a', players: [] }, 0)).toBe(
      playing,
    );
  });

  it('gives the round to the fewest guesses, even if slower', () => {
    let s = start();
    s = guess(s, 'b', 'CRANE', 1100);
    s = guess(s, 'b', 'APPLE', 1200);
    expect(s.phase).toBe('playing');
    s = guess(s, 'a', 'APPLE', 9000);
    expect(s.phase).toBe('results');
    expect(s.players.map((p) => p.wins)).toEqual([1, 0]);
    expect(rankRace(s.players).map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('breaks a tie by time', () => {
    let s = start();
    s = guess(s, 'b', 'APPLE', 2000);
    s = guess(s, 'a', 'APPLE', 3000);
    expect(s.players.map((p) => p.wins)).toEqual([0, 1]);
    expect(s.players[1].solvedMs).toBe(1000);
  });

  it('ignores repeats, malformed words, strangers and guesses after solving', () => {
    let s = guess(start(), 'a', 'CRANE', 1100);
    expect(guess(s, 'a', 'CRANE', 1200)).toBe(s);
    expect(guess(s, 'a', 'CRAN', 1200)).toBe(s);
    expect(guess(s, 'x', 'APPLE', 1200)).toBe(s);
    s = guess(s, 'a', 'APPLE', 1300);
    expect(guess(s, 'a', 'PLANE', 1400)).toBe(s);
  });

  it('refuses a word the dictionary does not know', async () => {
    await loadFullDictionary('en');
    const s = start();
    expect(guess(s, 'a', 'QQQQQ', 1100)).toBe(s);
    expect(guess(s, 'a', 'CRANE', 1100).players[0].guesses).toEqual(['CRANE']);
  });

  it('ends when all six attempts are used, without a winner', () => {
    let s = start();
    for (const id of ['a', 'b']) {
      for (const word of ['CRANE', 'PLANE', 'BRICK', 'MOIST', 'GHOUL', 'FJORD']) {
        s = guess(s, id, word, 2000);
      }
    }
    expect(s.phase).toBe('results');
    expect(s.players.map((p) => p.wins)).toEqual([0, 0]);
  });

  it('lets the host end a round, and keeps wins into the next one', () => {
    let s = guess(start(), 'b', 'APPLE', 1500);
    s = wordleRaceReducer(s, { type: 'FINISH' }, 1600);
    expect(s.phase).toBe('results');
    const next = start(s, 5000);
    expect(next.round).toBe(2);
    expect(next.players.map((p) => [p.wins, p.guesses.length])).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it('hides the word and other letters until the round is over', () => {
    const s = guess(start(), 'b', 'PLANE', 1100);
    const view = wordleRaceView(s, 0);
    expect(view.target).toBeNull();
    expect(view.players[1].words).toBeNull();
    expect(view.players[1].pattern[0]).toHaveLength(5);
    expect(JSON.stringify(view)).not.toContain('PLANE');
    expect(wordleRaceView(s, 1).me?.guesses).toEqual(['PLANE']);
    expect(wordleRaceView(s, null).me).toBeNull();
    const over = wordleRaceView(wordleRaceReducer(s, { type: 'FINISH' }, 1200), null);
    expect(over.target).toBe('APPLE');
    expect(over.players[1].words).toEqual(['PLANE']);
  });

  it('allows guesses only for oneself and steering only for the host', () => {
    const s = start();
    expect(wordleRaceAllows(s, { type: 'GUESS', playerId: 'b', guess: 'PLANE' }, 'b', 'a')).toBe(
      true,
    );
    expect(wordleRaceAllows(s, { type: 'GUESS', playerId: 'a', guess: 'PLANE' }, 'b', 'a')).toBe(
      false,
    );
    expect(wordleRaceAllows(s, { type: 'FINISH' }, 'b', 'a')).toBe(false);
    expect(wordleRaceAllows(s, { type: 'FINISH' }, 'a', 'a')).toBe(true);
  });
});

describe('a phone that claims to be another racer (#1228)', () => {
  it('sees none of their words and cannot spend their guesses', async () => {
    const t = createMemoryTransport();
    const peer = (playerId: string, isHost = false) => {
      const made = new SealedRoomPeer<RaceState, RaceAction, RaceView>(
        {
          reducer: (state, action) => wordleRaceReducer(state, action, 1100),
          allows: wordleRaceAllows,
          playerIds: (state) => state.players.map((p) => p.id),
          viewFor: wordleRaceView,
        },
        {
          keyPair: undefined,
          transport: t,
          channel: 'race',
          playerId,
          isHost,
          initialState: isHost ? start() : INITIAL_RACE_STATE,
          onChange: () => {},
        },
      );
      made.start();
      return made;
    };
    const host = peer('a', true);
    const ben = peer('b');
    const settle = async (...peers: { idle: () => Promise<void> }[]) => {
      for (let i = 0; i < 8; i++) for (const p of peers) await p.idle();
    };
    await settle(host, ben);
    ben.dispatch({ type: 'GUESS', playerId: 'b', guess: 'CRANE' });
    await settle(host, ben);
    const guesses = () => host.current?.players.find((p) => p.id === 'b')?.guesses;
    expect(guesses()).toBe(1);

    const posing = peer('b');
    await settle(host, ben, posing);
    posing.dispatch({ type: 'GUESS', playerId: 'b', guess: 'APPLE' });
    t.publish('race', {
      kind: 'action',
      from: 'b',
      action: { type: 'GUESS', playerId: 'b', guess: 'APPLE' },
    });
    await settle(host, ben, posing);
    expect([posing.current, posing.isRefused]).toEqual([null, true]);
    expect(guesses()).toBe(1);
    expect(JSON.stringify(ben.current)).toContain('CRANE');
  });
});
