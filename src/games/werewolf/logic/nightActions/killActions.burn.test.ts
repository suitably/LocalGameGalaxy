import { describe, expect, it } from 'vitest';
import { applyNightAction } from './index';
import { INITIAL_STATE, type GameState, type Player, type Role } from '../types';

const mk = (
  id: string,
  role: Role,
  isAlive = true,
  powerState: Player['powerState'] = {},
): Player => ({
  id,
  name: id,
  role,
  isAlive,
  needsToAct: false,
  powerState,
});

describe('handleBurn (audit5)', () => {
  it('does not burn an oiled player who is already dead', () => {
    const state: GameState = {
      ...INITIAL_STATE,
      players: [
        mk('w', 'WEREWOLF'),
        mk('v1', 'VILLAGER', false, { isOiled: true }),
        mk('v2', 'VILLAGER', true, { isOiled: true }),
      ],
      phase: 'NIGHT',
      round: 3,
    };
    const next = applyNightAction(state, { type: 'BURN' }, 'VILLAGER');
    expect(next.nightActionLog).toEqual(['v2']);
    expect(next.players.find((p) => p.id === 'v1')?.powerState.isDeadSoon).toBeUndefined();
  });
});
