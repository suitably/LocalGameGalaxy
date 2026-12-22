import { describe, expect, it } from 'vitest';
import { getScript, SCRIPTED_GAME_IDS } from '../scriptRegistry';
import {
  emptySession,
  sessionAllows,
  sessionReducer,
  skipMoveFor,
  type SessionState,
} from '../session';
import type { ScriptMove } from '../scriptTypes';
import { isTrump } from '../skatRules';
import type { SkatState } from '../skatTypes';
import { rankIndex } from '../cardDeck';
import type { ArschlochState } from '../arschloch';
import type { CaboState } from '../cabo';
import type { MauMauState } from '../maumau';
import type { SchwimmenState } from '../schwimmen';

const seated = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const started = (scriptId: string, count: number, seed: number) =>
  sessionReducer(emptySession(scriptId), {
    type: 'START',
    scriptId,
    players: seated(count),
    seed,
  });
const view = (s: SessionState, seat: number | null) => getScript(s.scriptId)!.view(s.game, seat);

describe('skipping an away player in the card games (#1247)', () => {
  for (const id of SCRIPTED_GAME_IDS) {
    const { minPlayers, maxPlayers } = getScript(id)!;
    it(`${id}: a skip always moves on, whoever the game waits for`, () => {
      for (const count of new Set([minPlayers, maxPlayers])) {
        for (const seed of [1, 7, 42]) {
          let state = started(id, count, seed);
          for (let i = 0; i < 400; i++) {
            const table = view(state, null);
            if (table.summary) {
              const next = view(state, 0).actions.find((a) => a.id === 'next');
              state = sessionReducer(state, {
                type: 'MOVE',
                seat: 0,
                move: { kind: 'action', id: next!.id },
              });
              continue;
            }
            const seat = table.active[0];
            const after = sessionReducer(state, { type: 'SKIP', seat });
            expect(after, `${id} step ${state.step}: ${JSON.stringify(table.status)}`).not.toBe(
              state,
            );
            state = after;
          }
        }
      }
    });
  }

  it('passes in Schwimmen and leaves the hand as it is, without knocking', () => {
    let state = started('schwimmen', 3, 7);
    state = sessionReducer(state, { type: 'SKIP', seat: view(state, null).active[0] });
    const seat = view(state, null).active[0];
    const before = state.game as SchwimmenState;
    const after = sessionReducer(state, { type: 'SKIP', seat }).game as SchwimmenState;
    expect(after.hands[seat]).toEqual(before.hands[seat]);
    expect(after.knocker).toBeNull();
    expect(after.turn).not.toBe(seat);
  });

  it('does nothing for a seat the game is not waiting for, and is the host alone', () => {
    const state = started('maumau', 3, 7);
    const active = view(state, null).active[0];
    expect(sessionReducer(state, { type: 'SKIP', seat: (active + 1) % 3 })).toBe(state);
    const skip = { type: 'SKIP', seat: active } as const;
    expect(sessionAllows(state, skip, 'p1', 'p0')).toBe(false);
    expect(sessionAllows(state, skip, 'p0', 'p0')).toBe(true);
  });

  const moved = (s: SessionState, seat: number, move: ScriptMove) => {
    const next = sessionReducer(s, { type: 'MOVE', seat, move });
    expect(next).not.toBe(s);
    return next;
  };
  const patched = <G>(s: SessionState, patch: (game: G) => Partial<G>): SessionState => ({
    ...s,
    game: { ...(s.game as G), ...patch(s.game as G) },
  });

  it('keeps the loss of an away Skat declarer small, one decision per skip', () => {
    let state = started('skat', 3, 1);
    const declarer = view(state, null).active[0];
    state = moved(state, declarer, { kind: 'action', id: 'bid', arg: 18 });
    while ((state.game as SkatState).phase === 'bidding') {
      state = sessionReducer(state, { type: 'SKIP', seat: view(state, null).active[0] });
    }
    const seat = (state.game as SkatState).declarer!;
    expect(skipMoveFor(state, seat)).toEqual({ kind: 'action', id: 'pickup' });
    state = sessionReducer(state, { type: 'SKIP', seat });
    expect((state.game as SkatState).phase).toBe('discard');

    const discard = skipMoveFor(state, seat) as Extract<ScriptMove, { kind: 'cards' }>;
    state = sessionReducer(state, { type: 'SKIP', seat });
    const declare = skipMoveFor(state, seat) as Extract<ScriptMove, { kind: 'action' }>;
    // Seed 1: diamonds is the lowest value this hand can declare over a bid of 18.
    const type = 'D';
    expect(declare).toEqual({ kind: 'action', id: 'declare', arg: type });
    expect(discard.cards.some((c) => isTrump(c, type))).toBe(false);
    expect(discard.cards.some((c) => /(A|10)$/.test(c))).toBe(false);
    state = sessionReducer(state, { type: 'SKIP', seat });
    expect((state.game as SkatState).game).toMatchObject({ type, hand: false });
  });

  const declarer = (patch: Partial<SkatState>) =>
    patched<SkatState>(started('skat', 3, 1), (g) => ({
      declarer: 0,
      turn: 0,
      bidding: { ...g.bidding, value: 18 },
      ...patch,
    }));

  it('prices a contract after "hand" as it is declared', () => {
    // With one jack: diamonds hand is 27, null hand 35 (not the 23 of a null after a pickup).
    const state = declarer({
      phase: 'declare',
      bidding: { ...(started('skat', 3, 1).game as SkatState).bidding, value: 20 },
      game: { type: 'grand', hand: true, ouvert: false },
      hands: [['CJ', 'H7', 'H8', 'H9', 'S7', 'S8', 'S9', 'C7', 'C8', 'D7'], [], []],
      skat: ['HQ', 'SQ'],
    });
    expect(skipMoveFor(state, 0)).toEqual({ kind: 'action', id: 'declare', arg: 'D' });
  });

  it('puts away the high cards for a null game', () => {
    // No jack: every suit starts at 45, so null (23) is the cheapest.
    const cards = ['C7', 'C8', 'C9', 'S7', 'S8', 'S9', 'H7', 'H8', 'HA', 'DA', 'D7', 'D8'];
    const state = declarer({ phase: 'discard', hands: [cards, [], []], skat: [] });
    const move = skipMoveFor(state, 0) as Extract<ScriptMove, { kind: 'cards' }>;
    expect([...move.cards].sort()).toEqual(['DA', 'HA']);
  });

  it('plays one card per skip, also for the seat that takes the trick', () => {
    let state = started('skat', 3, 7);
    state = moved(state, view(state, null).active[0], { kind: 'action', id: 'bid', arg: 18 });
    for (let i = 0; i < 40 && (state.game as SkatState).phase !== 'play'; i++) {
      state = sessionReducer(state, { type: 'SKIP', seat: view(state, null).active[0] });
    }
    for (let i = 0; i < 9; i++) {
      const before = (state.game as SkatState).hands.flat().length;
      state = sessionReducer(state, { type: 'SKIP', seat: view(state, null).active[0] });
      expect((state.game as SkatState).hands.flat()).toHaveLength(before - 1);
    }
  });

  it('wishes the first suit in Mau-Mau', () => {
    const state = patched<MauMauState>(started('maumau', 3, 7), () => ({ phase: 'wish' }));
    const seat = view(state, null).active[0];
    expect(skipMoveFor(state, seat)).toEqual({ kind: 'action', id: 'wish', arg: 'C' });
  });

  it('passes on a Cabo power and ends a Cabo look', () => {
    const power = patched<CaboState>(started('cabo', 3, 7), () => ({
      phase: 'power',
      power: 'peekOwn',
    }));
    const seat = view(power, null).active[0];
    expect(skipMoveFor(power, seat)).toMatchObject({ kind: 'action', id: 'skip' });
    const reveal = patched<CaboState>(power, () => ({
      phase: 'reveal',
      power: null,
      revealed: { seat, slot: 0 },
    }));
    expect(skipMoveFor(reveal, seat)).toMatchObject({ kind: 'action', id: 'endTurn' });
  });

  it('gives back the two lowest cards in the Arschloch exchange', () => {
    const state = patched<ArschlochState>(started('arschloch', 4, 7), () => ({
      phase: 'exchange',
      exchange: [{ from: 0, to: 3, count: 2 }],
      order: [0, 1, 2, 3],
      turn: 0,
    }));
    const { hands, ranks } = state.game as ArschlochState;
    const low = hands[0].map((c) => rankIndex(c, ranks)).sort((a, b) => a - b);
    const move = skipMoveFor(state, 0) as Extract<ScriptMove, { kind: 'cards' }>;
    expect(move.cards.map((c) => rankIndex(c, ranks)).sort((a, b) => a - b)).toEqual(
      low.slice(0, 2),
    );
  });
});
