import { describe, expect, it } from 'vitest';
import { getScript, SCRIPTED_GAME_IDS } from '../scriptRegistry';
import { emptySession, sessionAllows, sessionReducer, type SessionState } from '../session';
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
});
