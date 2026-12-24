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

/** The village votes `id` out. */
const voteOut = (id: string, players: Player[], round = 2): GameState =>
  gameReducer({ ...INITIAL_STATE, players, phase: 'VOTING', round }, { type: 'KILL_PLAYER', id });

const shoot = (state: GameState, targetId: string) =>
  gameReducer(state, { type: 'HUNTER_SHOT', targetId });

describe('a hunter who is voted out (#1384)', () => {
  const parity = () =>
    voteOut('hunter', [
      player('wolf', 'WEREWOLF'),
      player('hunter', 'HUNTER'),
      player('villager', 'VILLAGER'),
    ]);

  it('shoots before the wolves win by parity', () => {
    const state = parity();
    expect(state.phase).toBe('HUNTER_SHOT');
    expect(state.pendingHunterIds).toEqual(['hunter']);
    expect(state.winner).toBeNull();
  });

  it('wins the game for the village by hitting the last wolf', () => {
    expect(shoot(parity(), 'wolf')).toMatchObject({ phase: 'GAME_OVER', winner: 'VILLAGERS' });
  });

  it('leaves the win to the wolves by skipping or hitting a villager', () => {
    expect(shoot(parity(), '')).toMatchObject({ phase: 'GAME_OVER', winner: 'WEREWOLVES' });
    expect(shoot(parity(), 'villager')).toMatchObject({
      phase: 'GAME_OVER',
      winner: 'WEREWOLVES',
    });
  });

  it('shoots when dying with a lover who was voted out', () => {
    const state = voteOut('lover', [
      player('wolf', 'WEREWOLF'),
      player('hunter', 'HUNTER', { loverIds: ['lover'] }),
      player('lover', 'VILLAGER', { loverIds: ['hunter'] }),
      player('villager', 'VILLAGER'),
    ]);
    expect(state).toMatchObject({ phase: 'HUNTER_SHOT', pendingHunterIds: ['hunter'] });
  });

  it('goes on with the next night when the shot breaks the parity', () => {
    const state = voteOut('hunter', [
      player('wolf', 'WEREWOLF'),
      player('wolf2', 'WEREWOLF'),
      player('hunter', 'HUNTER'),
      player('a', 'VILLAGER'),
      player('b', 'VILLAGER'),
    ]);
    expect(shoot(state, 'wolf')).toMatchObject({ phase: 'NIGHT', round: 3, winner: null });
  });

  it("does not delay the angel's win in the first vote", () => {
    const state = voteOut(
      'angel',
      [
        player('wolf', 'WEREWOLF'),
        player('angel', 'ANGEL', { loverIds: ['hunter'] }),
        player('hunter', 'HUNTER', { loverIds: ['angel'] }),
        player('villager', 'VILLAGER'),
      ],
      1,
    );
    expect(state).toMatchObject({ phase: 'GAME_OVER', winner: 'ANGEL' });
  });

  it('gets no shot at the village once the last wolf died too', () => {
    const wolf = player('wolf', 'WEREWOLF', { loverIds: ['hunter'] });
    const hunter = player('hunter', 'HUNTER', { loverIds: ['wolf'] });
    expect(voteOut('hunter', [wolf, hunter, player('villager', 'VILLAGER')])).toMatchObject({
      phase: 'GAME_OVER',
      winner: 'VILLAGERS',
    });
    expect(voteOut('hunter', [wolf, hunter])).toMatchObject({
      phase: 'GAME_OVER',
      winner: 'NOBODY',
    });
  });
});
