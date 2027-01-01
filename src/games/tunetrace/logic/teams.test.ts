import { describe, expect, it } from 'vitest';
import { assignTeams, carryTeams, giveDecade, hasEmptyTeam, pinTeams, sidesOf } from './teams';

const NAMES = ['Anna', 'Ben', 'Clara', 'David', 'Eva'];
const teamName = (team: number) => `Team ${team + 1}`;

describe('assignTeams', () => {
  it('spreads the players evenly', () => {
    expect(assignTeams(NAMES, {}, 2)).toEqual([0, 1, 0, 1, 0]);
    expect(assignTeams(NAMES, {}, 3)).toEqual([0, 1, 2, 0, 1]);
  });

  it('keeps who was put into a team and fills up the smallest one', () => {
    expect(assignTeams(NAMES, { Clara: 1, Eva: 1 }, 2)).toEqual([0, 0, 1, 0, 1]);
  });

  it('ignores a team that does not exist and names of object members', () => {
    expect(assignTeams(['Anna', 'Ben'], { Anna: 3 }, 2)).toEqual([0, 1]);
    expect(assignTeams(['constructor', 'toString'], {}, 2)).toEqual([0, 1]);
  });

  it('puts nobody into a team when there are none', () => {
    expect(assignTeams(['Anna', 'Ben'], {}, 0)).toEqual([-1, -1]);
  });

  it('moves nobody when a pinned player leaves or another one joins', () => {
    const pinned = pinTeams(NAMES, assignTeams(NAMES, {}, 2));
    expect(assignTeams(['Anna', 'Clara', 'David', 'Eva'], pinned, 2)).toEqual([0, 0, 1, 0]);
    expect(assignTeams([...NAMES, 'Finn'], pinned, 2)).toEqual([0, 1, 0, 1, 0, 1]);
  });
});

describe('carryTeams', () => {
  const teams = [0, 1, 0, 1, 0];

  it('moves nobody when a player leaves, and puts a new one into the smallest team', () => {
    const players = ['Anna', 'Clara', 'David', 'Eva', 'Finn'];
    expect(carryTeams(NAMES, teams, players, players, 2)).toEqual([0, 0, 1, 0, 1]);
  });

  it('knows a player by the old name, and a new one under a name that became free', () => {
    const players = ['Nina', 'Clara', 'David', 'Eva', 'Ben'];
    const before = ['Ben', 'Clara', 'David', 'Eva', undefined];
    expect(carryTeams(NAMES, teams, players, before, 2)).toEqual([1, 0, 1, 0, 0]);
  });
});

describe('sidesOf', () => {
  it('gives every team one timeline', () => {
    expect(sidesOf(['Anna', 'Ben', 'Clara'], [0, 1, 0], 2, teamName)).toEqual([
      { id: '0', name: 'Team 1', members: ['Anna', 'Clara'] },
      { id: '1', name: 'Team 2', members: ['Ben'] },
    ]);
  });

  it('gives every player one without teams', () => {
    const sides = sidesOf(['Anna', 'Ben'], [], 0, teamName);
    expect(sides).toEqual([
      { id: '0', name: 'Anna' },
      { id: '1', name: 'Ben' },
    ]);
    expect(hasEmptyTeam(sides)).toBe(false);
  });

  it('keeps a team nobody is in, so the setup can say so', () => {
    expect(hasEmptyTeam(sidesOf(['Anna', 'Ben'], [0, 0], 2, teamName))).toBe(true);
    expect(hasEmptyTeam(sidesOf(['Anna', 'Ben'], [0, 1], 2, teamName))).toBe(false);
  });
});

describe('giveDecade', () => {
  const marksOf = (...args: Parameters<typeof giveDecade>) =>
    giveDecade(...args).map(({ decadeIsEnough }) => decadeIsEnough);

  it('goes to the marked players', () => {
    const sides = sidesOf(['Anna', 'Ben'], [], 0, teamName);
    expect(marksOf(sides, ['Ben'])).toEqual([false, true]);
  });

  it('goes to a team only when all its members are marked', () => {
    const sides = sidesOf(['Anna', 'Ben', 'Clara'], [0, 1, 0], 2, teamName);
    expect(marksOf(sides, ['Anna', 'Ben'])).toEqual([false, true]);
    expect(marksOf(sides, ['Anna', 'Clara'])).toEqual([true, false]);
  });
});
