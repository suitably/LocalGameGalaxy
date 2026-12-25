import { describe, expect, it } from 'vitest';
import { lastNightsProtected } from '../guardian';
import { applyNightAction } from './index';
import { INITIAL_STATE, type GameState, type Player, type Role } from '../types';

const mk = (id: string, role: Role, powerState: Player['powerState'] = {}): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState,
});

const stateOf = (players: Player[]): GameState => ({
  ...INITIAL_STATE,
  players,
  phase: 'NIGHT',
  round: 2,
});

const byId = (s: GameState, id: string) => s.players.find((p) => p.id === id)!;
const base = () => [
  mk('w', 'WEREWOLF'),
  mk('v1', 'VILLAGER'),
  mk('v2', 'VILLAGER'),
  mk('v3', 'VILLAGER'),
];

describe('handleProtect', () => {
  it('protects the chosen target', () => {
    const next = applyNightAction(stateOf(base()), { type: 'PROTECT', targetId: 'v1' }, 'GUARDIAN');
    expect(byId(next, 'v1').powerState.isProtected).toBe(true);
    expect(byId(next, 'v2').powerState.isProtected).toBeUndefined();
  });

  it('PROTECT remembers whom the guardian chose, for the next night only (#1641)', () => {
    const players = [...base(), mk('g', 'GUARDIAN')];
    const next = applyNightAction(
      stateOf(players),
      { type: 'PROTECT', targetId: 'v1' },
      'GUARDIAN',
    );
    const { powerState } = byId(next, 'g');
    expect(lastNightsProtected(powerState, next.round + 1)).toBe('v1');
    expect(lastNightsProtected(powerState, next.round + 2)).toBeNull();
    expect(lastNightsProtected({}, 1)).toBeNull();
  });

  it('survivor self-protect (empty target) protects and uses a charge', () => {
    const players = [...base(), mk('s', 'SURVIVOR', { protectionsLeft: 2 })];
    const next = applyNightAction(stateOf(players), { type: 'PROTECT', targetId: '' }, 'SURVIVOR');
    expect(byId(next, 's').powerState).toEqual({ protectionsLeft: 1, isProtected: true });
    expect(byId(next, 'v1').powerState.isProtected).toBeUndefined();
  });

  it('survivor without protectionsLeft field goes to -1 (current behaviour)', () => {
    const players = [...base(), mk('s', 'SURVIVOR')];
    const next = applyNightAction(stateOf(players), { type: 'PROTECT', targetId: '' }, 'SURVIVOR');
    expect(byId(next, 's').powerState.protectionsLeft).toBe(-1);
  });

  it('survivor is not charged when someone else is protected, but is also protected (current behaviour)', () => {
    const players = [...base(), mk('s', 'SURVIVOR', { protectionsLeft: 2 })];
    const next = applyNightAction(
      stateOf(players),
      { type: 'PROTECT', targetId: 'v1' },
      'GUARDIAN',
    );
    expect(byId(next, 'v1').powerState.isProtected).toBe(true);
    expect(byId(next, 's').powerState.isProtected).toBeUndefined();
    expect(byId(next, 's').powerState.protectionsLeft).toBe(2);
  });
});

describe('handleLinkLovers', () => {
  it('links both players to each other', () => {
    const next = applyNightAction(
      stateOf(base()),
      { type: 'LINK_LOVERS', targetIds: ['v1', 'v2'] },
      'CUPID',
    );
    expect(byId(next, 'v1').powerState.loverIds).toEqual(['v2']);
    expect(byId(next, 'v2').powerState.loverIds).toEqual(['v1']);
  });

  it('supports multiple links and does not duplicate', () => {
    let s = applyNightAction(
      stateOf(base()),
      { type: 'LINK_LOVERS', targetIds: ['v1', 'v2'] },
      'CUPID',
    );
    s = applyNightAction(s, { type: 'LINK_LOVERS', targetIds: ['v1', 'v3'] }, 'CUPID');
    s = applyNightAction(s, { type: 'LINK_LOVERS', targetIds: ['v1', 'v2'] }, 'CUPID');
    expect(byId(s, 'v1').powerState.loverIds).toEqual(['v2', 'v3']);
    expect(byId(s, 'v2').powerState.loverIds).toEqual(['v1']);
  });

  it('ignores a malformed target list', () => {
    const action = { type: 'LINK_LOVERS', targetIds: ['v1'] } as unknown as Parameters<
      typeof applyNightAction
    >[1];
    const next = applyNightAction(stateOf(base()), action, 'CUPID');
    expect(next.players).toEqual(base());
  });
});

describe('simple status handlers', () => {
  it('GIVE_EGG marks the targets', () => {
    const next = applyNightAction(
      stateOf(base()),
      { type: 'GIVE_EGG', targetIds: ['v1', 'v2'] },
      'EASTER_BUNNY',
    );
    expect(byId(next, 'v1').powerState.hasEgg).toBe(true);
    expect(byId(next, 'v2').powerState.hasEgg).toBe(true);
    expect(byId(next, 'v3').powerState.hasEgg).toBeUndefined();
  });

  it('CHOOSE_CAMP sets the wolfdog camp', () => {
    const players = [...base(), mk('d', 'WOLFDOG')];
    const next = applyNightAction(
      stateOf(players),
      { type: 'CHOOSE_CAMP', camp: 'WEREWOLF' },
      'WOLFDOG',
    );
    expect(byId(next, 'd').powerState.chosenCamp).toBe('WEREWOLF');
    expect(byId(next, 'v1').powerState.chosenCamp).toBeUndefined();
  });

  it('CHOOSE_CAMP sets the camp of a custom role that acts, not of the wolfdog', () => {
    const next = applyNightAction(
      stateOf([...base(), mk('d', 'WOLFDOG'), mk('c', 'uuid-1')]),
      { type: 'CHOOSE_CAMP', camp: 'WEREWOLF' },
      'uuid-1',
    );
    expect(byId(next, 'c').powerState.chosenCamp).toBe('WEREWOLF');
    expect(byId(next, 'd').powerState.chosenCamp).toBeUndefined();
  });

  it('OIL oils the targets', () => {
    const next = applyNightAction(
      stateOf(base()),
      { type: 'OIL', targetIds: ['v2', 'v3'] },
      'ARSONIST',
    );
    expect(byId(next, 'v2').powerState.isOiled).toBe(true);
    expect(byId(next, 'v3').powerState.isOiled).toBe(true);
    expect(byId(next, 'v1').powerState.isOiled).toBeUndefined();
  });

  it('CURSE curses the target', () => {
    const next = applyNightAction(stateOf(base()), { type: 'CURSE', targetId: 'v1' }, 'BLACK_CAT');
    expect(byId(next, 'v1').powerState.isCursed).toBe(true);
    expect(byId(next, 'v2').powerState.isCursed).toBeUndefined();
  });

  it('SLEEP sets sleepingAt on the Dorfmatratze', () => {
    const players = [...base(), mk('m', 'DORFMATRATZE')];
    const next = applyNightAction(
      stateOf(players),
      { type: 'SLEEP', targetId: 'v2' },
      'DORFMATRATZE',
    );
    expect(byId(next, 'm').powerState.sleepingAt).toBe('v2');
    expect(byId(next, 'v2').powerState.sleepingAt).toBeUndefined();
  });
});

describe('handleStealRole', () => {
  const thiefState = (victim: Player) =>
    stateOf([...base(), mk('t', 'THIEF', { isOiled: true }), victim]);

  it('thief takes a plain role, victim becomes a villager with empty state', () => {
    const next = applyNightAction(
      thiefState(mk('x', 'SEER', { isCursed: true })),
      { type: 'STEAL_ROLE', targetId: 'x' },
      'THIEF',
    );
    expect(byId(next, 't')).toMatchObject({ role: 'SEER', powerState: {} });
    expect(byId(next, 'x')).toMatchObject({ role: 'VILLAGER', powerState: {} });
  });

  it.each([
    ['WITCH', { hasHealPotion: true, hasKillPotion: true }],
    ['SURVIVOR', { protectionsLeft: 2 }],
    ['WISE', { canSurviveWerewolf: true }],
    ['BLACK_WEREWOLF', { hasInfected: true }],
  ] as [Role, Player['powerState']][])('initialises power state for stolen %s', (role, ps) => {
    const next = applyNightAction(
      thiefState(mk('x', role)),
      { type: 'STEAL_ROLE', targetId: 'x' },
      'THIEF',
    );
    expect(byId(next, 't').role).toBe(role);
    expect(byId(next, 't').powerState).toEqual(ps);
  });

  it('keeps a couple linked both ways when the thief steals from a lover or is one (#1383)', () => {
    const steal = (lovers: [string, string]) => {
      const linked = applyNightAction(
        thiefState(mk('x', 'SEER')),
        { type: 'LINK_LOVERS', targetIds: lovers },
        'CUPID',
      );
      return applyNightAction(linked, { type: 'STEAL_ROLE', targetId: 'x' }, 'THIEF');
    };
    for (const [a, b] of [
      ['x', 'v1'],
      ['t', 'v1'],
      ['t', 'x'],
    ]) {
      const next = steal([a, b]);
      expect(byId(next, a).powerState).toEqual({ loverIds: [b] });
      expect(byId(next, b).powerState).toEqual({ loverIds: [a] });
      expect(byId(next, 't').role).toBe('SEER');
      expect(byId(next, 'x').role).toBe('VILLAGER');
    }
  });

  it('a custom role steals for itself, not for the thief', () => {
    const next = applyNightAction(
      stateOf([...base(), mk('t', 'THIEF'), mk('c', 'uuid-1'), mk('x', 'SEER')]),
      { type: 'STEAL_ROLE', targetId: 'x' },
      'uuid-1',
    );
    expect(['t', 'c', 'x'].map((id) => byId(next, id).role)).toEqual(['THIEF', 'SEER', 'VILLAGER']);
  });

  it('does nothing without thief or victim', () => {
    const noVictim = applyNightAction(
      thiefState(mk('x', 'SEER')),
      { type: 'STEAL_ROLE', targetId: 'nobody' },
      'THIEF',
    );
    expect(byId(noVictim, 't').role).toBe('THIEF');
    const noThief = applyNightAction(
      stateOf(base()),
      { type: 'STEAL_ROLE', targetId: 'v1' },
      'THIEF',
    );
    expect(noThief.players).toEqual(base());
  });
});
