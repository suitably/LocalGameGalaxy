import { describe, it, expect } from 'vitest';
import type { TabletopAction } from '../tabletopReducer';
import { tabletopReducer } from '../tabletopReducer';
import type { TabletopGameDefinition, TabletopWidget } from '../types';
import { lockableWidgets, sanitizeLockedHandRequests, usesPlayerLock } from '../playerLocks';
import { authorizeSeatIntent, isHostOnlyAction } from '../intentAuthorization';
import { validateAndSanitizeGame } from '../gameValidator';
import { applyGameDelta, diffGame, type GameDelta } from '../stateDelta';

const w = (id: string, extra: Record<string, unknown>) =>
  ({ id, x: 0, y: 0, width: 1, height: 1, zIndex: 1, ...extra }) as unknown as TabletopWidget;

const widgets: Record<string, TabletopWidget> = {
  deck: w('deck', { type: 'deck', cardIds: ['d1'], lockedForPlayers: true }),
  open: w('open', { type: 'deck', cardIds: ['o1'] }),
  d1: w('d1', { type: 'card' }),
  o1: w('o1', { type: 'card' }),
  die: w('die', { type: 'die', sides: 6, currentValue: 1, lockedForPlayers: true }),
  free: w('free', { type: 'die', sides: 6, currentValue: 1 }),
  h0: w('h0', { type: 'holder', isHand: true, ownerSeat: 0, childIds: ['mine'] }),
  mine: w('mine', { type: 'card' }),
  gm: w('gm', { type: 'holder', dropTarget: true, childIds: ['kept'], lockedForPlayers: true }),
  kept: w('kept', { type: 'card' }),
  discard: w('discard', { type: 'holder', dropTarget: true, childIds: [] }),
};
const game: Pick<TabletopGameDefinition, 'table' | 'widgets' | 'lockedHandRequests'> = {
  table: { width: 1000, height: 800 },
  widgets,
  lockedHandRequests: ['offer'],
};
const seat0 = { spectator: false, seat: 0 };
const allowed = (action: TabletopAction) => authorizeSeatIntent(action, seat0, game);

describe('playerLocks (#926)', () => {
  it('a phone cannot draw from, shuffle or roll a locked widget', () => {
    expect(allowed({ type: 'DRAW_CARD', payload: { deckId: 'deck', targetHolderId: 'h0' } })).toBe(
      false,
    );
    expect(allowed({ type: 'SHUFFLE_DECK', payload: { deckId: 'deck' } })).toBe(false);
    expect(allowed({ type: 'ROLL_DIE', payload: { dieId: 'die' } })).toBe(false);
    expect(allowed({ type: 'DRAW_CARD', payload: { deckId: 'open', targetHolderId: 'h0' } })).toBe(
      true,
    );
    expect(allowed({ type: 'ROLL_DIE', payload: { dieId: 'free' } })).toBe(true);
  });

  it('a locked holder is no play target, and what lies in it stays put', () => {
    const play = (targetHolderId: string): TabletopAction => ({
      type: 'ANIMATE_CARD_TO_TABLE',
      payload: { cardId: 'mine', targetHolderId },
    });
    expect(allowed(play('gm'))).toBe(false);
    expect(allowed(play('discard'))).toBe(true);
    expect(allowed({ type: 'MOVE_WIDGET', payload: { id: 'kept', x: 5, y: 5 } })).toBe(false);
    expect(allowed({ type: 'FLIP_WIDGETS', payload: { ids: ['mine', 'kept'] } })).toBe(false);
  });

  it('locks only the hand request kinds the host turned off; answers stay possible', () => {
    const ask: TabletopAction = {
      type: 'HAND_REQUEST',
      payload: { op: 'ask', from: 0, to: 1, ask: { mode: 'count', count: 1 } },
    };
    const offer: TabletopAction = {
      type: 'HAND_REQUEST',
      payload: { op: 'offer', from: 0, to: 1, offer: { mode: 'random', count: 1 } },
    };
    const answer: TabletopAction = {
      type: 'HAND_REQUEST',
      payload: { op: 'answer', kind: 'offer', from: 1, to: 0, answer: { type: 'accept' } },
    };
    expect(allowed(ask)).toBe(true);
    expect(allowed(offer)).toBe(false);
    expect(allowed(answer)).toBe(true);
    expect(usesPlayerLock(ask, { ...game, lockedHandRequests: ['view', 'offer'] })).toBe(true);
  });

  it('nothing is locked by default', () => {
    const open = { widgets: { die: { ...widgets.die, lockedForPlayers: undefined } } };
    expect(usesPlayerLock({ type: 'ROLL_DIE', payload: { dieId: 'die' } }, open)).toBe(false);
  });

  it('only the host sets the hand request locks; the reducer keeps known kinds once', () => {
    const lock: TabletopAction = {
      type: 'LOCK_HAND_REQUESTS',
      payload: { kinds: ['view', 'view', 'bogus' as 'view'] },
    };
    expect(isHostOnlyAction(lock)).toBe(true);
    const start = { game: validateAndSanitizeGame({ id: 'g', name: 'G' }), flyingCards: [] };
    const locked = tabletopReducer(start, lock);
    expect(locked.game.lockedHandRequests).toEqual(['view']);
    expect(tabletopReducer(locked, lock)).toBe(locked);
    const unlocked = tabletopReducer(locked, {
      type: 'LOCK_HAND_REQUESTS',
      payload: { kinds: [] },
    });
    expect(unlocked.game.lockedHandRequests).toEqual([]);
    // The unlock reaches the phones: a delta is sent as JSON, which drops undefined fields.
    const delta = JSON.parse(JSON.stringify(diffGame(locked.game, unlocked.game))) as GameDelta;
    expect(applyGameDelta(locked.game, delta).lockedHandRequests).toEqual([]);
  });

  it('a card or piece dropped onto a locked holder counts as using it', () => {
    const table = { width: 1000, height: 800 } as TabletopGameDefinition['table'];
    const placed = {
      ...widgets,
      gm: { ...widgets.gm, x: 100, y: 100, width: 200, height: 200 },
      discard: { ...widgets.discard, x: 500, y: 100, width: 200, height: 200 },
      mine: { ...widgets.mine, width: 80, height: 120 },
      piece: w('piece', { type: 'token', width: 56, height: 56 }),
    };
    const lockGame = { widgets: placed, table };
    const play = (x: number): TabletopAction => ({
      type: 'PLAY_CARD_FROM_HAND',
      payload: { cardId: 'mine', position: { x, y: 120 } },
    });
    const take = (x: number): TabletopAction => ({
      type: 'TAKE_PIECE_FROM_SUPPLY',
      payload: { pieceId: 'piece', targetPosition: { x, y: 150 } },
    });
    expect(usesPlayerLock(play(150), lockGame)).toBe(true);
    expect(usesPlayerLock(play(550), lockGame)).toBe(false);
    expect(usesPlayerLock(take(150), lockGame)).toBe(true);
    expect(usesPlayerLock(take(550), lockGame)).toBe(false);
  });

  it('a saved game keeps its locks', () => {
    const saved = validateAndSanitizeGame({
      id: 'g',
      name: 'G',
      widgets: { die: widgets.die },
      lockedHandRequests: ['offer', 'nope'],
    } as Parameters<typeof validateAndSanitizeGame>[0]);
    expect(saved.lockedHandRequests).toEqual(['offer']);
    expect(saved.widgets.die.lockedForPlayers).toBe(true);
    expect(sanitizeLockedHandRequests('view')).toBeUndefined();
  });
});

describe('lockableWidgets (#926)', () => {
  it('lists decks, play areas, dice, counters and tools by name; never hands or cards', () => {
    const sections = lockableWidgets({
      ...widgets,
      c: w('c', { type: 'counter', value: 0, step: 1, label: 'Score' }),
      b: w('b', { type: 'button', text: 'Go', routine: [] }),
      open: { ...widgets.open, label: 'A pile' },
    });
    expect(sections.map((s) => [s.group, s.widgets.map((x) => x.id)])).toEqual([
      ['decks', ['open', 'deck']],
      ['holders', ['discard', 'gm']],
      ['dice', ['die', 'free']],
      ['counters', ['c']],
      ['tools', ['b']],
    ]);
  });
});
