import { describe, expect, it } from 'vitest';
import { DURAK_OPTIONS, HAND_SIZE, rulesOf, transfer, transferCards } from './durakRules';
import type { DurakState } from './durak';

// Card ids: suit letter + rank (see cardDeck.rankOf).
const state = (over: Partial<DurakState> = {}): DurakState =>
  ({
    hands: [
      ['S6', 'H7'],
      ['D6', 'C6', 'H9'],
      ['S8', 'S9', 'S10'],
    ],
    stock: [],
    trump: 'H',
    table: [{ attack: 'S6', defense: null }],
    attacker: 0,
    defender: 1,
    turn: 1,
    passed: [0],
    limit: 6,
    phase: 'play',
    durak: null,
    losses: [0, 0, 0],
    last: null,
    rules: { transfer: true, neighbours: true },
    ...over,
  }) as unknown as DurakState;

describe('rulesOf', () => {
  it('defaults both options on', () => {
    expect(rulesOf()).toEqual({ transfer: true, neighbours: true });
    expect(DURAK_OPTIONS.map((o) => o.id)).toEqual(['transfer', 'neighbours']);
  });
  it('honours explicit choices', () => {
    expect(rulesOf({ transfer: false })).toEqual({ transfer: false, neighbours: true });
  });
});

describe('transferCards', () => {
  it('offers defender cards of the attack rank', () => {
    expect(transferCards(state())).toEqual(['D6', 'C6']);
  });
  it('is empty when the rule is off or the rules are missing', () => {
    expect(transferCards(state({ rules: { transfer: false, neighbours: true } }))).toEqual([]);
    expect(transferCards(state({ rules: undefined }))).toEqual([]);
  });
  it('is empty once a card was beaten', () => {
    const s = state({ table: [{ attack: 'S6', defense: 'S7' }] });
    expect(transferCards(s)).toEqual([]);
  });
  it('is empty when it is not the defender turn or the table is empty', () => {
    expect(transferCards(state({ turn: 0 }))).toEqual([]);
    expect(transferCards(state({ table: [] }))).toEqual([]);
  });
  it('is empty when the next player cannot take one more card than on the table', () => {
    const s = state({ hands: [['S6'], ['D6'], ['S8']] });
    expect(transferCards(s)).toEqual([]);
  });
  it('is empty at the hand-size limit', () => {
    const table = Array.from({ length: HAND_SIZE }, () => ({ attack: 'S6', defense: null }));
    expect(transferCards(state({ table }))).toEqual([]);
  });
});

describe('transfer', () => {
  it('moves the attack on to the next defender', () => {
    const out = transfer(state(), 'D6');
    expect(out.hands[1]).toEqual(['C6', 'H9']);
    expect(out.table).toEqual([
      { attack: 'S6', defense: null },
      { attack: 'D6', defense: null },
    ]);
    expect(out.attacker).toBe(1);
    expect(out.defender).toBe(2);
    expect(out.turn).toBe(2);
    expect(out.passed).toEqual([]);
    expect(out.limit).toBe(3);
    expect(out.last).toBe('transferred');
  });
  it('ignores a card that does not transfer', () => {
    const s = state();
    expect(transfer(s, 'H9')).toBe(s);
  });
});
