import { describe, expect, it } from 'vitest';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import { validateAndSanitizeGame, type RawTabletopGameInput } from '../gameValidator';

const LEGACY = 'https://cloud-1.steamusercontent.com/ugc/abc/';

describe('LH-3 validateAndSanitizeGame mutates its input', () => {
  it('does not rewrite the raw card frontContent URL in place', () => {
    const front = { type: 'image', value: LEGACY };
    const raw = {
      name: 'G',
      widgets: { c1: { id: 'c1', type: 'card', frontContent: front } },
    } as unknown as RawTabletopGameInput;
    const out = validateAndSanitizeGame(raw);
    expect(
      (out.widgets.c1 as unknown as { frontContent: { value: string } }).frontContent.value,
    ).toMatch(/^https:\/\/steamusercontent-a\.akamaihd\.net\//);
    expect(front.value).toBe(LEGACY);
  });
});

describe('LH-4 blank identifiers', () => {
  it('falls back to a slug when the id is only whitespace', () => {
    const out = validateAndSanitizeGame({ id: '   ', name: 'My Game' } as RawTabletopGameInput);
    expect(out.id).toBe('my-game');
  });

  it('falls back to the default name when the name is only whitespace', () => {
    const out = validateAndSanitizeGame({ name: '   ' } as RawTabletopGameInput);
    expect(out.name.length).toBeGreaterThan(0);
  });
});

describe('LH-5 player counts', () => {
  it('ignores NaN and fractional player counts', () => {
    const out = validateAndSanitizeGame({
      name: 'G',
      minPlayers: NaN,
      maxPlayers: 2.5,
    } as RawTabletopGameInput);
    expect(Number.isInteger(out.minPlayers)).toBe(true);
    expect(Number.isInteger(out.maxPlayers)).toBe(true);
  });
});

describe('#1731 lists and routines the reducer relies on', () => {
  const load = (widgets: Record<string, unknown>) =>
    ({
      game: validateAndSanitizeGame({ name: 'x', widgets } as RawTabletopGameInput),
      flyingCards: [],
    }) as TabletopGameState;

  it('fills missing id lists, so the first action on them does not throw', () => {
    const s = load({ h: { type: 'holder' }, c: { type: 'card' }, d: { type: 'deck' } });
    expect(s.game.widgets.h).toMatchObject({ childIds: [] });
    expect(s.game.widgets.d).toMatchObject({ cardIds: [], cardCount: 0 });
    const actions: TabletopAction[] = [
      { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'c', holderId: 'h' } },
      { type: 'DRAW_CARD', payload: { deckId: 'd' } },
      { type: 'SHUFFLE_DECK', payload: { deckId: 'd' } },
    ];
    for (const action of actions) expect(() => tabletopReducer(s, action)).not.toThrow();
  });

  it('keeps only ids in the lists and leaves a bag without items alone', () => {
    const { widgets } = load({
      d: { type: 'deck', cardIds: ['a', 7, null, 'b'], cardCount: 9 },
      bag: { type: 'bag', itemIds: ['a', {}] },
      endless: { type: 'bag', isInfinite: true },
    }).game;
    expect(widgets.d).toMatchObject({ cardIds: ['a', 'b'], cardCount: 2 });
    expect(widgets.bag).toMatchObject({ itemIds: ['a'] });
    expect(widgets.endless).not.toHaveProperty('itemIds');
  });

  it('empties routines and triggers that do not validate and keeps valid ones', () => {
    const roll = [{ op: 'ROLL', dice: ['x'] }];
    const s = load({
      bogus: { type: 'button', routine: [{ op: 'BOGUS' }], triggers: 'nope' },
      text: { type: 'button', routine: 'nope' },
      none: { type: 'button' },
      good: { type: 'button', routine: roll },
    });
    expect(s.game.widgets.bogus).toMatchObject({ routine: [], triggers: [] });
    expect(s.game.widgets.good).toMatchObject({ routine: roll });
    for (const buttonId of ['bogus', 'text', 'none'])
      expect(() =>
        tabletopReducer(s, { type: 'RUN_ROUTINE', payload: { buttonId, now: 1 } }),
      ).not.toThrow();
  });
});
