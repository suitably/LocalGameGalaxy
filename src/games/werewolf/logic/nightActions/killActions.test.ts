import { describe, expect, it } from 'vitest';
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

const stateOf = (players: Player[], nightActionLog: string[] = []): GameState => ({
  ...INITIAL_STATE,
  players,
  phase: 'NIGHT',
  round: 2,
  nightActionLog,
});

const byId = (s: GameState, id: string) => s.players.find((p) => p.id === id)!;

const base = () => [
  mk('w', 'WEREWOLF'),
  mk('v1', 'VILLAGER'),
  mk('v2', 'VILLAGER'),
  mk('v3', 'VILLAGER'),
];

describe('handleKill', () => {
  it('logs the target and marks it dead soon', () => {
    const next = applyNightAction(stateOf(base()), { type: 'KILL', targetId: 'v1' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual(['v1']);
    expect(byId(next, 'v1').powerState.isDeadSoon).toBe(true);
    expect(byId(next, 'v2').powerState.isDeadSoon).toBeUndefined();
  });

  it('ignores an empty target', () => {
    const next = applyNightAction(stateOf(base()), { type: 'KILL', targetId: '' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual([]);
  });

  it('fails against a protected target', () => {
    const players = [
      mk('w', 'WEREWOLF'),
      mk('v1', 'VILLAGER', { isProtected: true }),
      mk('v2', 'VILLAGER'),
      mk('v3', 'VILLAGER'),
    ];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'v1' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual([]);
    expect(byId(next, 'v1').powerState.isDeadSoon).toBeUndefined();
  });

  it('Dorfmatratze away from home survives', () => {
    const players = [...base(), mk('m', 'DORFMATRATZE', { sleepingAt: 'v1' })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'm' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual([]);
  });

  it('Dorfmatratze is safe from the Ripper unless she sleeps at his place (#1643)', () => {
    const killWhileAt = (sleepingAt: string) => {
      const players = [...base(), mk('r', 'RIPPER'), mk('m', 'DORFMATRATZE', { sleepingAt })];
      return applyNightAction(stateOf(players), { type: 'KILL', targetId: 'm' }, 'RIPPER');
    };
    expect(killWhileAt('v1').nightActionLog).toEqual([]);
    expect(killWhileAt('r').nightActionLog).toEqual(['m']);
  });

  it('Dorfmatratze is safe from the pack unless she sleeps at the last wolf, the White Werewolf (#2157)', () => {
    const killWhileAt = (sleepingAt: string, wolfAlive: boolean) => {
      const [wolf, ...villagers] = base();
      const players = [
        { ...wolf, isAlive: wolfAlive },
        ...villagers,
        mk('ww', 'WHITE_WEREWOLF'),
        mk('m', 'DORFMATRATZE', { sleepingAt }),
      ];
      return applyNightAction(stateOf(players), { type: 'KILL', targetId: 'm' }, 'WEREWOLF');
    };
    expect(killWhileAt('ww', true).nightActionLog).toEqual([]);
    expect(killWhileAt('v1', false).nightActionLog).toEqual([]);
    expect(killWhileAt('ww', false).nightActionLog).toEqual(['m']);
  });

  it('Dorfmatratze sleeping at home can die', () => {
    const players = [...base(), mk('m', 'DORFMATRATZE', { sleepingAt: 'm' })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'm' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual(['m']);
  });

  it('Dorfmatratze sleeping at the victim dies with them', () => {
    const players = [...base(), mk('m', 'DORFMATRATZE', { sleepingAt: 'v1' })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'v1' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual(['v1', 'm']);
    expect(byId(next, 'm').powerState.isDeadSoon).toBe(true);
    expect(byId(next, 'v1').powerState.isDeadSoon).toBe(true);
  });

  it('does not duplicate a linked Dorfmatratze already in the log', () => {
    const players = [...base(), mk('m', 'DORFMATRATZE', { sleepingAt: 'v1' })];
    const next = applyNightAction(
      stateOf(players, ['m']),
      { type: 'KILL', targetId: 'v1' },
      'WEREWOLF',
    );
    expect(next.nightActionLog).toEqual(['m', 'v1']);
  });

  it('Wise elder survives one werewolf attack and loses the shield', () => {
    const players = [...base(), mk('e', 'WISE', { canSurviveWerewolf: true })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'e' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual([]);
    expect(byId(next, 'e').powerState.canSurviveWerewolf).toBe(false);
    expect(next.nightDecisions[0]).toEqual({ role: 'WISE', action: { type: 'SURVIVE' } });
  });

  it('Wise elder is killed by a non-werewolf role', () => {
    const players = [...base(), mk('e', 'WISE', { canSurviveWerewolf: true })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'e' }, 'WITCH');
    expect(next.nightActionLog).toEqual(['e']);
  });

  it('Wise elder without shield is killed', () => {
    const players = [...base(), mk('e', 'WISE', { canSurviveWerewolf: false })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'e' }, 'WEREWOLF');
    expect(next.nightActionLog).toEqual(['e']);
  });

  it('spends the witch poison and keeps her heal potion (#1382)', () => {
    const players = [...base(), mk('wi', 'WITCH', { hasHealPotion: true, hasKillPotion: true })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'v1' }, 'WITCH');
    expect(next.nightActionLog).toEqual(['v1']);
    expect(byId(next, 'wi').powerState).toEqual({ hasHealPotion: true, hasKillPotion: false });
  });

  it('spends the witch poison on a target who is not at home', () => {
    const players = [
      ...base(),
      mk('m', 'DORFMATRATZE', { sleepingAt: 'v1' }),
      mk('wi', 'WITCH', { hasKillPotion: true }),
    ];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'm' }, 'WITCH');
    expect(next.nightActionLog).toEqual([]);
    expect(byId(next, 'wi').powerState.hasKillPotion).toBe(false);
  });

  it('keeps the witch poison when the werewolves kill', () => {
    const players = [...base(), mk('wi', 'WITCH', { hasKillPotion: true })];
    const next = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'v1' }, 'WEREWOLF');
    expect(byId(next, 'wi').powerState.hasKillPotion).toBe(true);
  });
});

describe('handleInfect', () => {
  it('turns the target into an infected werewolf and removes it from the log', () => {
    const players = [...base(), mk('b', 'BLACK_WEREWOLF', { hasInfected: true })];
    const s = stateOf(players, ['v1']);
    s.players = s.players.map((p) =>
      p.id === 'v1' ? { ...p, powerState: { isDeadSoon: true } } : p,
    );
    const next = applyNightAction(s, { type: 'INFECT', targetId: 'v1' }, 'BLACK_WEREWOLF');
    expect(byId(next, 'v1').role).toBe('WEREWOLF');
    expect(byId(next, 'v1').powerState).toEqual({ isInfected: true, isDeadSoon: false });
    expect(byId(next, 'b').powerState.hasInfected).toBe(false);
    expect(next.nightActionLog).toEqual([]);
  });

  it('also spares a Dorfmatratze sleeping at the infected player', () => {
    const players = [...base(), mk('m', 'DORFMATRATZE', { sleepingAt: 'v1', isDeadSoon: true })];
    const next = applyNightAction(
      stateOf(players, ['v1', 'm']),
      { type: 'INFECT', targetId: 'v1' },
      'BLACK_WEREWOLF',
    );
    expect(byId(next, 'm').powerState.isDeadSoon).toBe(false);
    expect(next.nightActionLog).toEqual([]);
  });
});

describe('handleHeal', () => {
  it('also saves a Dorfmatratze sleeping at the healed player (#1635)', () => {
    const players = [...base(), mk('m', 'DORFMATRATZE', { sleepingAt: 'v1' }), mk('h', 'WITCH')];
    const killed = applyNightAction(stateOf(players), { type: 'KILL', targetId: 'v1' }, 'WEREWOLF');
    expect(killed.nightActionLog).toEqual(['v1', 'm']);
    const healed = applyNightAction(killed, { type: 'HEAL', targetId: 'v1' }, 'WITCH');
    expect(healed.nightActionLog).toEqual([]);
    expect(byId(healed, 'm').powerState.isDeadSoon).toBe(false);
    const guestOnly = applyNightAction(killed, { type: 'HEAL', targetId: 'm' }, 'WITCH');
    expect(guestOnly.nightActionLog).toEqual(['v1']);
  });

  it('clears dead-soon and log entry, and spends the witch potion', () => {
    const players = [...base(), mk('wi', 'WITCH', { hasHealPotion: true })];
    const s = stateOf(players, ['v1', 'v2']);
    s.players = s.players.map((p) =>
      p.id === 'v1' ? { ...p, powerState: { isDeadSoon: true } } : p,
    );
    const next = applyNightAction(s, { type: 'HEAL', targetId: 'v1' }, 'WITCH');
    expect(byId(next, 'v1').powerState.isDeadSoon).toBe(false);
    expect(byId(next, 'wi').powerState.hasHealPotion).toBe(false);
    expect(next.nightActionLog).toEqual(['v2']);
  });

  it('does not spend the potion when a non-witch role heals', () => {
    const players = [...base(), mk('wi', 'WITCH', { hasHealPotion: true })];
    const next = applyNightAction(
      stateOf(players, ['v1']),
      { type: 'HEAL', targetId: 'v1' },
      'VILLAGER',
    );
    expect(byId(next, 'wi').powerState.hasHealPotion).toBe(true);
    expect(next.nightActionLog).toEqual([]);
  });
});

describe('handleBurn', () => {
  it('adds every oiled player to the log once and marks them dead soon', () => {
    const players = [
      mk('w', 'WEREWOLF'),
      mk('v1', 'VILLAGER', { isOiled: true }),
      mk('v2', 'VILLAGER', { isOiled: true }),
      mk('v3', 'VILLAGER'),
    ];
    const next = applyNightAction(stateOf(players, ['v1']), { type: 'BURN' }, 'VILLAGER');
    expect(next.nightActionLog).toEqual(['v1', 'v2']);
    expect(byId(next, 'v1').powerState.isDeadSoon).toBe(true);
    expect(byId(next, 'v2').powerState.isDeadSoon).toBe(true);
    expect(byId(next, 'v3').powerState.isDeadSoon).toBeUndefined();
  });
});
