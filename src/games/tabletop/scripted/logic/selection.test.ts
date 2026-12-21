import { describe, expect, it } from 'vitest';
import { moveOf, normalize, NO_SELECTION, playableAlone, toggleCard } from './selection';
import type { ScriptView } from './scriptTypes';

const view = (over: Partial<ScriptView> = {}): ScriptView =>
  ({
    hand: ['S7', 'H8', 'D9'],
    select: 'many',
    targets: [],
    ...over,
  }) as unknown as ScriptView;

describe('normalize', () => {
  it('drops cards that left the hand', () => {
    expect(normalize({ cards: ['S7', 'CK'], target: null }, view()).cards).toEqual(['S7']);
  });
  it('keeps only the last pick in select=one', () => {
    expect(normalize({ cards: ['S7', 'H8'], target: null }, view({ select: 'one' })).cards).toEqual(
      ['H8'],
    );
  });
  it('clears cards in select=none', () => {
    expect(normalize({ cards: ['S7'], target: null }, view({ select: 'none' })).cards).toEqual([]);
  });
  it('keeps a valid target, auto-picks a single one, otherwise clears', () => {
    expect(normalize({ cards: [], target: 'T2' }, view({ targets: ['T1', 'T2'] })).target).toBe(
      'T2',
    );
    expect(normalize({ cards: [], target: 'X' }, view({ targets: ['T1'] })).target).toBe('T1');
    expect(
      normalize({ cards: [], target: 'X' }, view({ targets: ['T1', 'T2'] })).target,
    ).toBeNull();
  });
});

describe('toggleCard', () => {
  it('adds and removes in many mode', () => {
    const a = toggleCard(NO_SELECTION, 'S7', view());
    expect(a.cards).toEqual(['S7']);
    expect(toggleCard(a, 'H8', view()).cards).toEqual(['S7', 'H8']);
    expect(toggleCard(a, 'S7', view()).cards).toEqual([]);
  });
  it('replaces in one mode and ignores taps in none mode', () => {
    const a = toggleCard({ cards: ['S7'], target: null }, 'H8', view({ select: 'one' }));
    expect(a.cards).toEqual(['H8']);
    expect(toggleCard(NO_SELECTION, 'S7', view({ select: 'none' }))).toBe(NO_SELECTION);
  });
});

describe('moveOf', () => {
  it('omits an empty target', () => {
    expect(moveOf({ cards: ['S7'], target: null })).toEqual({ kind: 'cards', cards: ['S7'] });
    expect(moveOf({ cards: ['S7'], target: 'T' })).toEqual({
      kind: 'cards',
      cards: ['S7'],
      target: 'T',
    });
  });
});

describe('playableAlone', () => {
  it('asks without a target when there are none', () => {
    expect(playableAlone('S7', view(), (m) => m.kind === 'cards' && !('target' in m))).toBe(true);
  });
  it('is true when any target accepts the card', () => {
    const v = view({ targets: ['T1', 'T2'] });
    const allowed = (m: { kind: string; target?: string }) => m.target === 'T2';
    expect(playableAlone('S7', v, allowed as never)).toBe(true);
    expect(playableAlone('S7', v, () => false)).toBe(false);
  });
});
