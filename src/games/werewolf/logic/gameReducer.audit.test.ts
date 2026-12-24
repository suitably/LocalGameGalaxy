import { describe, it, expect } from 'vitest';
import { gameReducer } from './gameReducer';
import { INITIAL_STATE, type GameState, type Player } from './types';
import { isWerewolf } from './utils';
import { DEFAULT_ROLES } from './defaultRoles';
import { NIGHT_ROLE_ORDER } from './nightRoles';

const P = (id: string, role: string, extra: Partial<Player['powerState']> = {}): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState: extra,
});
const st = (players: Player[], phase: GameState['phase'], round = 1): GameState => ({
  ...INITIAL_STATE,
  players,
  phase,
  round,
});

describe('werewolf audit', () => {
  it('renames one player in the setup (#1288)', () => {
    const s = st([P('a', 'VILLAGER'), P('b', 'WEREWOLF')], 'SETUP');
    const next = gameReducer(s, { type: 'RENAME_PLAYER', id: 'b', name: 'Ben' });
    expect(next.players).toEqual([s.players[0], { ...s.players[1], name: 'Ben' }]);
  });

  it('LC-WW-1: night kill that leaves wolves >= villagers ends the game at daybreak', () => {
    let s = st([P('w', 'WEREWOLF'), P('a', 'VILLAGER'), P('b', 'VILLAGER')], 'NIGHT');
    s = gameReducer(s, {
      type: 'NIGHT_ACTION',
      role: 'WEREWOLF',
      action: { type: 'KILL', targetId: 'a' },
    });
    s = gameReducer(s, { type: 'NEXT_PHASE' });
    expect(s.winner).toBe('WEREWOLVES');
    expect(s.phase).toBe('GAME_OVER');
  });

  it('LC-WW-2: witch poison killing the last wolf ends the game at daybreak', () => {
    let s = st(
      [P('w', 'WEREWOLF'), P('wi', 'WITCH', { hasKillPotion: true }), P('a', 'VILLAGER')],
      'NIGHT',
    );
    s = gameReducer(s, {
      type: 'NIGHT_ACTION',
      role: 'WITCH',
      action: { type: 'KILL', targetId: 'w' },
    });
    s = gameReducer(s, { type: 'NEXT_PHASE' });
    expect(s.winner).toBe('VILLAGERS');
  });

  it('LC-WW-3: CHOOSE_CAMP WEREWOLF makes the wolfdog count as a werewolf', () => {
    let s = st([P('d', 'WOLFDOG'), P('a', 'VILLAGER')], 'NIGHT');
    s = gameReducer(s, {
      type: 'NIGHT_ACTION',
      role: 'WOLFDOG',
      action: { type: 'CHOOSE_CAMP', camp: 'WEREWOLF' },
    });
    expect(isWerewolf(s.players[0], DEFAULT_ROLES)).toBe(true);
  });

  it('LC-WW-4: survivor self-protection spends a use', () => {
    let s = st([P('s', 'SURVIVOR', { protectionsLeft: 2 }), P('w', 'WEREWOLF')], 'NIGHT');
    s = gameReducer(s, {
      type: 'NIGHT_ACTION',
      role: 'SURVIVOR',
      action: { type: 'PROTECT', targetId: '' },
    });
    expect(s.players[0].powerState.protectionsLeft).toBe(1);
  });

  it('LC-WW-5: witch healing herself spends the heal potion', () => {
    let s = st(
      [P('wi', 'WITCH', { hasHealPotion: true, isDeadSoon: true }), P('w', 'WEREWOLF')],
      'NIGHT',
    );
    s = gameReducer(s, {
      type: 'NIGHT_ACTION',
      role: 'WITCH',
      action: { type: 'HEAL', targetId: 'wi' },
    });
    expect(s.players[0].powerState.hasHealPotion).toBe(false);
  });

  it('LC-WW-6: a lynch (KILL_PLAYER) does not carry the previous night log into the next night', () => {
    let s = st(
      [
        P('w', 'WEREWOLF'),
        P('a', 'VILLAGER'),
        P('b', 'VILLAGER'),
        P('c', 'VILLAGER'),
        P('d', 'VILLAGER'),
      ],
      'NIGHT',
    );
    s = gameReducer(s, {
      type: 'NIGHT_ACTION',
      role: 'WEREWOLF',
      action: { type: 'KILL', targetId: 'a' },
    });
    s = gameReducer(s, { type: 'NEXT_PHASE' }); // DAY
    s = gameReducer(s, { type: 'NEXT_PHASE' }); // VOTING
    s = gameReducer(s, { type: 'KILL_PLAYER', id: 'b' });
    expect(s.phase).toBe('NIGHT');
    expect(s.nightActionLog).toEqual([]);
  });

  it('LC-WW-7: angel that survives a round-1 lynch becomes a villager', () => {
    let s = st(
      [P('g', 'ANGEL'), P('w', 'WEREWOLF'), P('a', 'VILLAGER'), P('b', 'VILLAGER')],
      'VOTING',
      1,
    );
    s = gameReducer(s, { type: 'KILL_PLAYER', id: 'a' });
    expect(s.phase).toBe('NIGHT');
    expect(s.players.find((p) => p.id === 'g')?.role).toBe('VILLAGER');
  });

  it('LC-WW-8: NEXT_PHASE does not mutate its input state (lover cascade)', () => {
    const s0 = st(
      [
        P('w', 'WEREWOLF'),
        P('a', 'VILLAGER', { loverIds: ['b'] }),
        P('b', 'VILLAGER'),
        P('c', 'VILLAGER'),
      ],
      'NIGHT',
    );
    const s = gameReducer(s0, {
      type: 'NIGHT_ACTION',
      role: 'WEREWOLF',
      action: { type: 'KILL', targetId: 'a' },
    });
    gameReducer(s, { type: 'NEXT_PHASE' });
    expect(s.nightActionLog).toEqual(['a']);
  });

  it('LC-WW-9: survivor protection (called last in the night) still saves them from the wolves', () => {
    expect(NIGHT_ROLE_ORDER.indexOf('SURVIVOR')).toBeLessThan(NIGHT_ROLE_ORDER.indexOf('WEREWOLF'));
  });
});
