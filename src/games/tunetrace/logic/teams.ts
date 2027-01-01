/**
 * Teams of the game with timelines: who is in which team [ID: GAME-TUNETRACE-TEAMS-LOGIC]
 */
import type { TimelineSide } from './types';

/** What the round picture of a player or team shows: the initial of a name, the number of a team. */
export const badgeOf = ({ name, members }: TimelineSide, index: number): string =>
  members ? String(index + 1) : name;

/** 0: everybody plays for themselves. */
export const TEAM_COUNTS = [0, 2, 3, 4] as const;

/** Team number from 0 by player name, for the players somebody put into a team. */
export type TeamPicks = Readonly<Record<string, number>>;

/** The team of every player (-1 without teams); whoever is in none yet joins the smallest one. */
export function assignTeams(
  names: readonly string[],
  picks: TeamPicks,
  teamCount: number,
): number[] {
  const sizes = Array.from({ length: teamCount }, () => 0);
  const picked = names.map((name) => {
    const team = Object.hasOwn(picks, name) ? picks[name] : -1;
    if (team < 0 || team >= teamCount) return null;
    sizes[team] += 1;
    return team;
  });
  return picked.map((team) => {
    if (team !== null) return team;
    const smallest = sizes.indexOf(Math.min(...sizes));
    sizes[smallest] += 1;
    return smallest;
  });
}

/** Keeps the teams as they are, so that later players do not move the others. */
export const pinTeams = (names: readonly string[], teams: readonly number[]): TeamPicks =>
  Object.fromEntries(names.map((name, index) => [name, teams[index]]));

/**
 * The teams for other `players`: whoever stays keeps the team, new ones join the smallest. `before`
 * holds the name each of them had in `names`, undefined for a new player.
 */
export function carryTeams(
  names: readonly string[],
  teams: readonly number[],
  players: readonly string[],
  before: readonly (string | undefined)[],
  teamCount: number,
): number[] {
  const kept = players.flatMap((name, index) => {
    const was = names.findIndex((old) => old === before[index]);
    return was < 0 ? [] : [[name, teams[was]] as const];
  });
  return assignTeams(players, Object.fromEntries(kept), teamCount);
}

/** Who gets a timeline: every team with its members, or without teams every player. */
export function sidesOf(
  names: readonly string[],
  teams: readonly number[],
  teamCount: number,
  teamName: (team: number) => string,
): TimelineSide[] {
  if (!teamCount) return names.map((name, index) => ({ id: String(index), name }));
  return Array.from({ length: teamCount }, (_, team) => ({
    id: String(team),
    name: teamName(team),
    members: names.filter((_name, index) => teams[index] === team),
  }));
}

export const hasEmptyTeam = (sides: readonly TimelineSide[]): boolean =>
  sides.some(({ members }) => members?.length === 0);

/** The handicap "decade is enough" for marked players, and for teams in which everybody is marked. */
export const giveDecade = (
  sides: readonly TimelineSide[],
  marked: readonly string[],
): TimelineSide[] =>
  sides.map((side) => ({
    ...side,
    decadeIsEnough: (side.members ?? [side.name]).every((name) => marked.includes(name)),
  }));
