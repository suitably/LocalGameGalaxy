import { describe, expect, it } from 'vitest';
import { gameReducer } from './gameReducer';
import { INITIAL_STATE, type GameState, type Player } from './types';

const player = (id: string, role: string, powerState: Player['powerState'] = {}): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState,
});

/** The night ends with `killed` as its victims. */
const dawn = (killed: string[], players: Player[]): GameState =>
  gameReducer(
    { ...INITIAL_STATE, players, phase: 'NIGHT', round: 2, nightActionLog: killed },
    { type: 'NEXT_PHASE' },
  );

const wolf = player('wolf', 'WEREWOLF');
const hunter = player('hunter', 'HUNTER');
const villager = player('villager', 'VILLAGER');

describe('a hunter who dies at night (#1406)', () => {
  it('gets no shot at the village once the last wolf died too', () => {
    expect(dawn(['hunter', 'wolf'], [wolf, hunter, villager])).toMatchObject({
      phase: 'GAME_OVER',
      winner: 'VILLAGERS',
      pendingHunterIds: [],
      nextPhaseAfterShot: null,
    });
  });

  it('gets no shot when nobody is left to hit', () => {
    expect(dawn(['hunter', 'wolf'], [wolf, hunter])).toMatchObject({
      phase: 'GAME_OVER',
      winner: 'NOBODY',
      pendingHunterIds: [],
    });
  });

  it('gets no shot when the last wolf dies as their lover', () => {
    const couple = [
      player('wolf', 'WEREWOLF', { loverIds: ['hunter'] }),
      player('hunter', 'HUNTER', { loverIds: ['wolf'] }),
    ];
    expect(dawn(['hunter'], [...couple, villager])).toMatchObject({
      phase: 'GAME_OVER',
      winner: 'VILLAGERS',
    });
  });

  it('still shoots before the wolves win by parity', () => {
    const state = dawn(['hunter'], [wolf, hunter, villager]);
    expect(state).toMatchObject({
      phase: 'HUNTER_SHOT',
      pendingHunterIds: ['hunter'],
      nextPhaseAfterShot: 'DAY',
      winner: null,
    });
    const shot = gameReducer(state, { type: 'HUNTER_SHOT', targetId: 'wolf' });
    expect(shot).toMatchObject({ phase: 'GAME_OVER', winner: 'VILLAGERS' });
  });

  it('still shoots while another wolf is alive', () => {
    const state = dawn(
      ['hunter', 'wolf'],
      [wolf, player('wolf2', 'WEREWOLF'), hunter, villager, player('b', 'VILLAGER')],
    );
    expect(state).toMatchObject({ phase: 'HUNTER_SHOT', pendingHunterIds: ['hunter'] });
  });
});
