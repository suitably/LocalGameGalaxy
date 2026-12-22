import { describe, expect, it } from 'vitest';
import { dealActions } from '../dealCards';
import { authorizeSeatIntent } from '../intentAuthorization';
import { tabletopReducer, type TabletopAction } from '../tabletopReducer';
import type { TabletopGameDefinition, TabletopWidget } from '../types';

const base = { x: 0, y: 0, width: 80, height: 120, zIndex: 1 };
const hand = (id: string, ownerSeat: number) =>
  ({
    ...base,
    id,
    type: 'holder',
    isHand: true,
    ownerSeat,
    childIds: [],
    dropTargetTypes: ['card'],
    layout: 'fan',
  }) as unknown as TabletopWidget;
const deck = (cards: number) =>
  ({
    ...base,
    id: 'deck',
    type: 'deck',
    cardIds: Array.from({ length: cards }, (_, i) => `c${i}`),
    backContent: { type: 'color', value: '#000' },
  }) as unknown as TabletopWidget;
const widgets = (cards: number) =>
  Object.fromEntries([hand('h2', 1), hand('h1', 0), deck(cards)].map((w) => [w.id, w]));

describe('dealActions', () => {
  it('deals round robin in seat order', () => {
    const targets = dealActions(widgets(10), 'deck', 2).map(
      (a) => (a as { payload: { targetHolderId: string } }).payload.targetHolderId,
    );
    expect(targets).toEqual(['h1', 'h2', 'h1', 'h2']);
  });

  it('stops when the deck runs out', () => {
    expect(dealActions(widgets(3), 'deck', 5)).toHaveLength(3);
  });

  it('ignores anything that is not a deck', () => {
    expect(dealActions(widgets(3), 'h1')).toEqual([]);
  });
});

describe('DEAL', () => {
  const game = (extra: Record<string, unknown> = {}) =>
    ({ id: 'g', widgets: widgets(4), ...extra }) as unknown as TabletopGameDefinition;
  const deal: TabletopAction = { type: 'DEAL', payload: { deckId: 'deck', perHand: 1 } };

  it('is a seated player’s to send, not a seatless or spectating device’s', () => {
    expect(authorizeSeatIntent(deal, { spectator: false, seat: 1 }, game())).toBe(true);
    expect(authorizeSeatIntent(deal, { spectator: false, seat: null }, game())).toBe(false);
    expect(authorizeSeatIntent(deal, { spectator: true, seat: 1 }, game())).toBe(false);
  });

  it('is refused for a deck the host locked for players', () => {
    const locked = widgets(4);
    locked.deck = { ...locked.deck, lockedForPlayers: true };
    expect(
      authorizeSeatIntent(deal, { spectator: false, seat: 1 }, game({ widgets: locked })),
    ).toBe(false);
  });

  it('runs a hand’s drop trigger once per dealt card', () => {
    const table = widgets(4);
    table.counter = { ...base, id: 'counter', type: 'counter', value: 0 } as TabletopWidget;
    table.button = {
      ...base,
      id: 'button',
      type: 'button',
      triggers: [{ on: 'onDrop', holder: 'h1' }],
      routine: [{ op: 'COUNTER', counter: 'counter', delta: 1 }],
    } as unknown as TabletopWidget;
    const next = tabletopReducer(
      { game: game({ widgets: table }), flyingCards: [] },
      { type: 'DEAL', payload: { deckId: 'deck', perHand: 2 } },
    );
    expect((next.game.widgets.counter as unknown as { value: number }).value).toBe(2);
  });
});
