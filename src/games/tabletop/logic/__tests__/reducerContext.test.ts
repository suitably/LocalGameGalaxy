import { describe, it, expect } from 'vitest';
import { tabletopReducer, type TabletopAction } from '../tabletopReducer';
import { table, wid } from './routineFixture';

const state = table([wid('die', { type: 'die', sides: 6, currentValue: 1 })]);

describe('ROLL_DIE routes randomness through the routine context', () => {
  it('is reproducible for the same host seed instead of using Math.random', () => {
    const action: TabletopAction = {
      type: 'ROLL_DIE',
      payload: { dieId: 'die' },
      host: { seed: 7, seat: 0, now: 1 },
    };
    const a = tabletopReducer(state, action);
    const b = tabletopReducer(state, action);
    expect(a).toEqual(b);
  });
});
