import { describe, it, expect } from 'vitest';
import { applyGameDelta, composeDeltas, diffGame } from '../stateDelta';
import { EMPTY_HISTORY, recordChange, undoStep } from '../editHistory';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import type { TabletopGameDefinition, TabletopWidget } from '../types';

const widget = (id: string, x = 0) => ({ id, type: 'token', x, y: 0 }) as unknown as TabletopWidget;

const game = (widgets: TabletopWidget[]): TabletopGameDefinition =>
  ({
    id: 'g',
    name: 'G',
    version: '1',
    minPlayers: 1,
    maxPlayers: 4,
    supportedModes: ['local_pass_and_play'],
    table: { width: 100, height: 100 },
    widgets: Object.fromEntries(widgets.map((w) => [w.id, w])),
  }) as TabletopGameDefinition;

describe('stateDelta (#449)', () => {
  it('returns null when nothing changed', () => {
    const g = game([widget('a')]);
    expect(diffGame(g, g)).toBeNull();
    expect(diffGame(g, { ...g })).toBeNull();
  });

  it('carries changed, added and removed widgets and changed fields', () => {
    const a = widget('a');
    const prev = game([a, widget('b')]);
    const next = {
      ...prev,
      table: { width: 200, height: 100 },
      widgets: { a, c: widget('c'), d: widget('d', 5) },
    } as TabletopGameDefinition;
    const delta = diffGame(prev, next);
    expect(delta).toEqual({
      widgets: { c: next.widgets.c, d: next.widgets.d, b: null },
      fields: { table: { width: 200, height: 100 } },
    });
    expect(applyGameDelta(prev, delta!)).toEqual(next);
  });

  it('a moved widget round-trips through diff and apply', () => {
    const prev = game([widget('a'), widget('b')]);
    const next = { ...prev, widgets: { ...prev.widgets, a: widget('a', 42) } };
    const applied = applyGameDelta(prev, diffGame(prev, next)!);
    expect(applied.widgets.a).toEqual(widget('a', 42));
    expect(applied.widgets.b).toBe(prev.widgets.b);
  });
});

describe('removed top-level fields (#1728)', () => {
  const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  it('undo of the first zone, areas, lock and request reaches a guest', () => {
    const actions: TabletopAction[] = [
      {
        type: 'ADD_HIDDEN_ZONE',
        payload: { zone: { id: 'z', x: 0, y: 0, width: 10, height: 10, ownerSeat: 0 } },
      },
      { type: 'SET_PLAYER_AREAS', payload: { mode: 'one', seats: [] } },
      { type: 'LOCK_HAND_REQUESTS', payload: { kinds: ['view'] } },
    ];
    const start = game([widget('a')]);
    let host = { game: start, flyingCards: [] } as TabletopGameState;
    let guest = host;
    let history = EMPTY_HISTORY;
    const send = (next: TabletopGameState) => {
      const delta = diffGame(host.game, next.game);
      if (delta)
        guest = tabletopReducer(guest, { type: 'APPLY_REMOTE_DELTA', payload: wire(delta) });
      host = next;
    };
    for (const action of actions) {
      const next = tabletopReducer(host, action);
      history = recordChange(history, host.game, next.game);
      send(next);
    }
    expect(guest.game).toEqual(wire(host.game));
    expect(Object.keys(guest.game.hiddenZones ?? {})).toContain('z');
    for (let step = undoStep(history); step; step = undoStep(history)) {
      history = step.history;
      send(tabletopReducer(host, { type: 'APPLY_EDIT_DELTA', payload: step.delta }));
    }
    expect(host.game).toEqual(start);
    expect(guest.game).toEqual(start);
    expect('hiddenZones' in guest.game).toBe(false);
  });

  it('a later value wins over a removal when deltas are composed', () => {
    const g = game([]);
    const zoned = { ...g, ruleText: 'x' };
    const removed = diffGame(zoned, g)!;
    const added = diffGame(g, zoned)!;
    expect(applyGameDelta(g, wire(composeDeltas(removed, added))).ruleText).toBe('x');
    expect('ruleText' in applyGameDelta(zoned, wire(composeDeltas(added, removed)))).toBe(false);
  });
});
