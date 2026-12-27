import { describe, expect, it } from 'vitest';
import {
  applyOp,
  createState,
  validateCreateInput,
} from '../../../../../server/src/plugins/drawpot/core/logic';
import type {
  CreateDrawPotInput,
  DrawPotAdminView,
  DrawPotState,
} from '../../../../../server/src/plugins/drawpot/core/types';

const first = () => 0;
const P1 = 'participant-1';
const P2 = 'participant-2';

function pot(entries: string[], settings: Partial<CreateDrawPotInput['settings']>): DrawPotState {
  const input = validateCreateInput({ title: 'Test', entries, settings });
  if (typeof input === 'string') throw new Error(input);
  return createState('abc123', input, 'hash', 1000, first);
}

describe('host view of a draw pot', () => {
  const adminBody = (state: DrawPotState) =>
    applyOp(state, { op: 'admin-view', adminKeyHash: 'hash' }, 1, first).body as DrawPotAdminView;

  /** Every value anywhere in the answer, so that a new field cannot leak an id unnoticed. */
  const valuesOf = (v: unknown): unknown[] =>
    v && typeof v === 'object' ? Object.values(v).flatMap(valuesOf) : [v];

  it.each([
    { mode: 'pot', hostSeesResults: false },
    { mode: 'pot', hostSeesResults: true },
    { mode: 'secret-santa', hostSeesResults: false },
    { mode: 'secret-santa', hostSeesResults: true },
  ] as const)('never names a participant id to the host (#2191): %o', (settings) => {
    let state = pot(['Anna', 'Ben', 'Cleo'], { ...settings, maxDrawsPerParticipant: 2 });
    const draws = settings.mode === 'pot' ? [P2, P1, P2] : [P2, P1];
    draws.forEach((participantId, i) => {
      const op = { op: 'draw', participantId, identityId: String(i) } as const;
      state = applyOp(state, op, i, first).next as DrawPotState;
    });
    const view = adminBody(state);
    const values = valuesOf(view);
    expect(values).not.toContain(P1);
    expect(values).not.toContain(P2);
    // numbered by first draw, so the host can still tell the devices apart
    expect(view.draws.map((d) => d.participantId)).toEqual(['1', '2', '1'].slice(0, draws.length));
    expect(view.participantCount).toBe(2);
    // what the host does get opens nobody's draws
    for (const { participantId } of view.draws)
      expect(applyOp(state, { op: 'view', participantId }, 1, first).body).toMatchObject({
        myDraws: [],
      });
  });

  it('marks drawn entries for the host only when they may be known (#2191)', () => {
    const takenIn = (settings: Partial<CreateDrawPotInput['settings']>) => {
      const state = applyOp(
        pot(['A', 'B', 'C'], settings),
        { op: 'draw', participantId: P1, identityId: '1' },
        1,
        first,
      ).next as DrawPotState;
      return adminBody(state)
        .entries.filter((e) => e.taken)
        .map((e) => e.label);
    };
    expect(takenIn({})).toEqual([]);
    expect(takenIn({ hostSeesResults: true })).toEqual(['A']);
    // participants see it as well, the host only has to open the link
    expect(takenIn({ showEntries: true })).toEqual(['A']);
    // secret santa marks who has drawn, not who was drawn
    expect(takenIn({ mode: 'secret-santa' })).toEqual(['B']);
  });
});
