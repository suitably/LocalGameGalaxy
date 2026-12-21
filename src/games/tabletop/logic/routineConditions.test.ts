import { describe, expect, it } from 'vitest';
import { evaluateCondition, operandValue, parseCondition } from './routineConditions';
import type { RoutineCondition, TabletopWidget } from './types';

const base = { x: 0, y: 0, width: 10, height: 10, zIndex: 0 };
const widgets = Object.fromEntries(
  (
    [
      { ...base, id: 'cnt', type: 'counter', value: 7 },
      { ...base, id: 'die', type: 'die', currentValue: 4 },
      { ...base, id: 'deck', type: 'deck', cardIds: ['a', 'b', 'c'] },
      { ...base, id: 'hold', type: 'holder', childIds: ['a'] },
      { ...base, id: 'bagInf', type: 'bag', isInfinite: true },
      { ...base, id: 'bagN', type: 'bag', itemCount: 5 },
      { ...base, id: 'bagIds', type: 'bag', itemIds: ['x', 'y'], itemCount: 9 },
      { ...base, id: 'st', type: 'token', stateIndex: 2 },
      { ...base, id: 'plain', type: 'token' },
      { ...base, id: 's0', type: 'seat', index: 0, color: '#fff' },
      { ...base, id: 's1', type: 'seat', index: 1, color: '#fff', turn: true },
    ] as unknown as TabletopWidget[]
  ).map((w) => [w.id, w]),
);

describe('operandValue', () => {
  it('reads counters and dice only from matching widget types', () => {
    expect(operandValue({ of: 'counter', widget: 'cnt' }, widgets, null)).toBe(7);
    expect(operandValue({ of: 'die', widget: 'die' }, widgets, null)).toBe(4);
    expect(operandValue({ of: 'counter', widget: 'die' }, widgets, null)).toBeUndefined();
    expect(operandValue({ of: 'die', widget: 'cnt' }, widgets, null)).toBeUndefined();
  });
  it('counts decks, holders and bags', () => {
    expect(operandValue({ of: 'count', widget: 'deck' }, widgets, null)).toBe(3);
    expect(operandValue({ of: 'count', widget: 'hold' }, widgets, null)).toBe(1);
    expect(operandValue({ of: 'count', widget: 'bagInf' }, widgets, null)).toBe(Infinity);
    expect(operandValue({ of: 'count', widget: 'bagN' }, widgets, null)).toBe(5);
    expect(operandValue({ of: 'count', widget: 'bagIds' }, widgets, null)).toBe(2);
    expect(operandValue({ of: 'count', widget: 'cnt' }, widgets, null)).toBeUndefined();
  });
  it('defaults state to 0', () => {
    expect(operandValue({ of: 'state', widget: 'st' }, widgets, null)).toBe(2);
    expect(operandValue({ of: 'state', widget: 'plain' }, widgets, null)).toBe(0);
  });
  it('reads turn and caller; missing widget is undefined', () => {
    expect(operandValue({ of: 'turn' }, widgets, null)).toBe(1);
    expect(operandValue({ of: 'caller' }, widgets, 3)).toBe(3);
    expect(operandValue({ of: 'caller' }, widgets, null)).toBeUndefined();
    expect(operandValue({ of: 'counter', widget: 'gone' }, widgets, null)).toBeUndefined();
  });
});

describe('evaluateCondition', () => {
  const cond = (cmp: RoutineCondition['cmp'], right: RoutineCondition['right']) => ({
    left: { of: 'counter', widget: 'cnt' } as const,
    cmp,
    right,
  });
  it('compares against numbers with every operator', () => {
    expect(evaluateCondition(cond('==', 7), widgets, null)).toBe(true);
    expect(evaluateCondition(cond('!=', 7), widgets, null)).toBe(false);
    expect(evaluateCondition(cond('<', 8), widgets, null)).toBe(true);
    expect(evaluateCondition(cond('<=', 7), widgets, null)).toBe(true);
    expect(evaluateCondition(cond('>', 7), widgets, null)).toBe(false);
    expect(evaluateCondition(cond('>=', 7), widgets, null)).toBe(true);
  });
  it('compares against another operand', () => {
    expect(evaluateCondition(cond('>', { of: 'die', widget: 'die' }), widgets, null)).toBe(true);
  });
  it('is false when a side is unreadable, even for !=', () => {
    expect(evaluateCondition(cond('!=', { of: 'caller' }), widgets, null)).toBe(false);
  });
});

describe('parseCondition', () => {
  const ok = { left: { of: 'turn' }, cmp: '==', right: 2 };
  it('accepts valid conditions', () => {
    expect(parseCondition(ok)).toEqual(ok);
    expect(
      parseCondition({ left: { of: 'count', widget: 'deck' }, cmp: '>=', right: { of: 'caller' } }),
    ).not.toBeNull();
  });
  it('rejects bad shapes', () => {
    expect(parseCondition(null)).toBeNull();
    expect(parseCondition([])).toBeNull();
    expect(parseCondition({ ...ok, cmp: '=' })).toBeNull();
    expect(parseCondition({ ...ok, right: NaN })).toBeNull();
    expect(parseCondition({ ...ok, right: '2' })).toBeNull();
    expect(parseCondition({ ...ok, left: { of: 'counter' } })).toBeNull();
    expect(parseCondition({ ...ok, left: { of: 'counter', widget: '' } })).toBeNull();
    expect(parseCondition({ ...ok, left: { of: 'bogus' } })).toBeNull();
  });
});
