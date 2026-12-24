import { describe, expect, it } from 'vitest';
import { gameReducer } from './gameReducer';
import { INITIAL_STATE, type Action, type GameState, type Player } from './types';

const player = (id: string, role: string): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState: {},
});

const run = (state: GameState, ...actions: Action[]): GameState =>
  actions.reduce(gameReducer, state);

const seerLooksAt = (targetId: string): Action => ({
  type: 'NIGHT_ACTION',
  role: 'SEER',
  action: { type: 'CHECK_ROLE', targetId },
});

const table = [
  player('wolf', 'WEREWOLF'),
  player('seer', 'SEER'),
  player('hunter', 'HUNTER'),
  ...['v1', 'v2', 'v3', 'v4', 'v5'].map((id) => player(id, 'VILLAGER')),
];
const firstNight: GameState = { ...INITIAL_STATE, players: table, phase: 'NIGHT', round: 1 };

/** The first day's vote, after a night in which the seer looked at the wolf and the wolf killed `v1`. */
const firstVote = (): GameState =>
  run(
    firstNight,
    { type: 'NIGHT_ACTION', role: 'WEREWOLF', action: { type: 'KILL', targetId: 'v1' } },
    seerLooksAt('wolf'),
    { type: 'NEXT_PHASE' },
    { type: 'NEXT_PHASE' },
  );

describe('the night summary lists only the last night (#1415)', () => {
  it.each<[string, Action[]]>([
    ['a skipped vote', [{ type: 'NEXT_PHASE' }]],
    ['a vote that killed somebody', [{ type: 'KILL_PLAYER', id: 'v2' }]],
    [
      "a voted-out hunter's shot",
      [
        { type: 'KILL_PLAYER', id: 'hunter' },
        { type: 'HUNTER_SHOT', targetId: 'v2' },
      ],
    ],
    [
      'a voted-out hunter who does not shoot',
      [
        { type: 'KILL_PLAYER', id: 'hunter' },
        { type: 'HUNTER_SHOT', targetId: '' },
      ],
    ],
  ])('after %s', (_, vote) => {
    const voting = firstVote();
    expect(voting).toMatchObject({ phase: 'VOTING', round: 1 });
    expect(voting.nightDecisions).toHaveLength(2);

    const night = run(voting, ...vote);
    expect(night).toMatchObject({ phase: 'NIGHT', round: 2, nightActionLog: [] });
    expect(night.nightDecisions).toEqual([]);

    const day = run(night, seerLooksAt('v3'), { type: 'NEXT_PHASE' });
    expect(day.phase).toBe('DAY');
    expect(day.nightDecisions).toEqual([
      { role: 'SEER', action: { type: 'CHECK_ROLE', targetId: 'v3' } },
    ]);
  });

  it("keeps the night's actions when a hunter who died that night shoots at dawn", () => {
    const day = run(
      firstNight,
      { type: 'NIGHT_ACTION', role: 'WEREWOLF', action: { type: 'KILL', targetId: 'hunter' } },
      { type: 'NEXT_PHASE' },
      { type: 'HUNTER_SHOT', targetId: 'v2' },
    );
    expect(day.phase).toBe('DAY');
    expect(day.nightDecisions).toHaveLength(1);
  });
});
