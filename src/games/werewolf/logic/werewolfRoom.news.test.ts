/** Everybody in the room learns who was voted out and whom the hunter shot (#1640). */
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { narration } from '../hooks/useWerewolfRoom';
import type { Role } from './types';
import {
  INITIAL_WEREWOLF_ROOM,
  werewolfRoomReducer,
  type WerewolfRoomAction,
  type WerewolfRoomState,
} from './werewolfRoom';
import { werewolfRoomView } from './werewolfRoomView';

const IDS = ['a', 'b', 'c', 'd', 'e', 'f'];
const run = (state: WerewolfRoomState, ...actions: WerewolfRoomAction[]) =>
  actions.reduce(werewolfRoomReducer, state);

/** Game in the vote of day 1; `a` is the wolf. */
function voting(roles: Role[], lovers: string[] = []): WerewolfRoomState {
  const seats = IDS.slice(0, roles.length).map((id) => ({ id, name: id.toUpperCase() }));
  const started = run(
    INITIAL_WEREWOLF_ROOM,
    { type: 'SETUP', hostId: 'a', players: seats },
    { type: 'START', roles, narrator: false },
  );
  return {
    ...started,
    game: {
      ...started.game,
      phase: 'VOTING',
      round: 1,
      players: started.game.players.map((p, i) => ({
        ...p,
        role: roles[i],
        powerState: lovers.includes(p.id) ? { loverIds: lovers.filter((id) => id !== p.id) } : {},
      })),
    },
  };
}
const allVote = (state: WerewolfRoomState, pick: (voter: string) => string) =>
  run(
    state,
    ...state.game.players
      .filter((p) => p.isAlive)
      .map((p) => ({ type: 'VOTE' as const, playerId: p.id, target: pick(p.id) })),
  );
const voteOut = (state: WerewolfRoomState, id: string) =>
  allVote(state, (voter) => (voter === id ? 'a' : id));

const t = ((key: string, o?: Record<string, unknown>) =>
  [key.split('.').pop(), ...Object.values(o ?? {}).filter((v) => v && typeof v !== 'number')].join(
    ' ',
  )) as unknown as TFunction;
const says = (state: WerewolfRoomState) => narration(werewolfRoomView(state, null), t);
const news = (state: WerewolfRoomState, seat: number | null = null) =>
  werewolfRoomView(state, seat).news;

const TABLE: Role[] = ['WEREWOLF', 'HUNTER', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'];

describe('vote', () => {
  it('tells every seat who was voted out, together with the lover', () => {
    const night = voteOut(voting(TABLE, ['c', 'd']), 'c');
    expect(night.game.phase).toBe('NIGHT');
    for (const seat of [null, 0, 1, 2])
      expect(news(night, seat)).toEqual([{ type: 'VOTE', deaths: ['c', 'd'] }]);
    expect(says(night)).toBe('news_vote C news_lovers D narrate_night narrate_call WEREWOLF');
  });

  it('says that a tie put nobody out', () => {
    const night = allVote(
      voting(TABLE),
      (voter) => ({ a: 'b', b: 'a', c: 'a', d: 'b', e: 'c' })[voter] ?? 'd',
    );
    expect(night.game.phase).toBe('NIGHT');
    expect(news(night)).toEqual([{ type: 'VOTE', deaths: [] }]);
    expect(says(night)).toMatch(/^news_vote_nobody narrate_night/);
  });

  it('is old news once the night is over', () => {
    const day = run(voteOut(voting(TABLE), 'c'), { type: 'NIGHT_SKIP', playerId: 'a' });
    expect(day.game.phase).toBe('DAY');
    expect(news(day)).toEqual([]);
  });
});

describe('hunter', () => {
  it('voted out: first the vote, then the shot, both at nightfall', () => {
    const aiming = voteOut(voting(TABLE), 'b');
    expect(aiming.game.phase).toBe('HUNTER_SHOT');
    expect(says(aiming)).toBe('news_vote B narrate_hunter B');
    const night = run(aiming, { type: 'HUNTER_SHOT', playerId: 'b', targetId: 'c' });
    expect(news(night)).toEqual([
      { type: 'VOTE', deaths: ['b'] },
      { type: 'SHOT', hunter: 'b', deaths: ['c'] },
    ]);
    // The vote was said before the shot
    expect(says(night)).toMatch(/^news_shot C B narrate_night/);
  });

  it('killed at night: the shot is told in the morning and gone at the vote', () => {
    const aiming = run(voteOut(voting(TABLE), 'c'), {
      type: 'NIGHT_ACTION',
      playerId: 'a',
      action: { type: 'KILL', targetId: 'b' },
    });
    expect(aiming.game.phase).toBe('HUNTER_SHOT');
    expect(news(aiming)).toEqual([]);
    const day = run(aiming, { type: 'HUNTER_SHOT', playerId: 'b', targetId: 'd' });
    expect(day.game.phase).toBe('DAY');
    expect(says(day)).toBe('narrate_day B news_shot D B');
    const vote = run(
      day,
      ...['a', 'e', 'f'].map((playerId) => ({ type: 'READY' as const, playerId })),
    );
    expect(vote.game.phase).toBe('VOTING');
    expect(news(vote)).toEqual([]);
  });

  it('skipped by the host: everybody hears that nobody was shot', () => {
    const night = run(voteOut(voting(TABLE), 'b'), { type: 'SKIP_PLAYER' });
    expect(night.game.phase).toBe('NIGHT');
    expect(says(night)).toMatch(/^news_shot_nobody B narrate_night/);
  });
});
