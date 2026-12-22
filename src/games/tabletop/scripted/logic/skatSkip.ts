/**
 * Skat for a declarer who is away [ID: LOGIC-TABLETOP-SCRIPT-SKAT-SKIP]
 *
 * The host's skip (#1247) keeps their loss small: pick up the skat (no "hand" bonus), declare
 * the lowest value that covers the bid, put away the two cheapest cards that are no trumps (the two
 * highest cards for a null game).
 */
import { SUITS } from './cardDeck';
import type { CardId } from './cardDeck';
import {
  BASE_VALUE,
  cardPoints,
  isTrump,
  matadors,
  nullValue,
  strength,
  type SkatGameType,
} from './skatRules';
import type { ScriptMove } from './scriptTypes';
import type { SkatState } from './skatTypes';

/**
 * The contract with the lowest value; one that covers the bid comes before an overbid one.
 * `hand`: the skat was not picked up, which raises what is declared.
 */
function cheapest(cards: readonly CardId[], bid: number, hand = false): SkatGameType {
  const options = [...SUITS, 'grand' as const].map((type) => {
    const base = BASE_VALUE[type];
    const plain = (matadors(cards, type) + 1 + Number(hand)) * base;
    return {
      type: type as SkatGameType,
      over: plain < bid,
      value: plain < bid ? Math.ceil(bid / base) * base : plain,
      trumps: cards.filter((c) => isTrump(c, type)).length,
    };
  });
  const value = nullValue({ hand, ouvert: false });
  if (value >= bid) options.push({ type: 'null', over: false, value, trumps: 0 });
  options.sort(
    (a, b) => Number(a.over) - Number(b.over) || a.value - b.value || b.trumps - a.trumps,
  );
  return options[0].type;
}

export function skatSkipMove(s: SkatState, seat: number): ScriptMove | null {
  if (seat !== s.declarer) return null;
  const held = s.hands[seat];
  if (s.phase === 'pickup') return { kind: 'action', id: 'pickup' };
  if (s.phase === 'declare') {
    const arg = cheapest([...held, ...s.skat], s.bidding.value, s.game?.hand);
    return { kind: 'action', id: 'declare', arg };
  }
  if (s.phase !== 'discard') return null;
  const type = cheapest(held, s.bidding.value);
  // A null game is won with low cards, so the high ones go; else no trumps and few points.
  const rank = (c: CardId) =>
    type === 'null'
      ? [0, 0, -strength(c, type)]
      : [Number(isTrump(c, type)), cardPoints([c]), strength(c, type)];
  const cards = [...held].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return { kind: 'cards', cards: cards.slice(0, 2) };
}
