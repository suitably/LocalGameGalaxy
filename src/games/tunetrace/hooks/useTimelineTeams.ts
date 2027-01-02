import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { assignTeams, carryTeams, pinTeams, sidesOf, type TeamPicks } from '../logic/teams';

/**
 * The teams chosen in the setup (none with a `teamCount` of 0) and who is in which, beginning with
 * `first`. Not `playing` in teams, as in a game together, keeps the choice, but every player is a
 * side of their own.
 */
export function useTimelineTeams(
  names: readonly string[],
  playing: boolean,
  first: { teamCount: number; picks: TeamPicks },
) {
  const { t } = useTranslation();
  const [teamCount, setCount] = useState(first.teamCount);
  const [picks, setPicks] = useState<TeamPicks>(first.picks);
  const teams = assignTeams(names, picks, teamCount);

  const sidesFor = (players: readonly string[], teamOf: readonly number[]) =>
    sidesOf(players, teamOf, playing ? teamCount : 0, (team) =>
      t('games.tunetrace.timeline.team', { number: team + 1 }),
    );

  return {
    teamCount,
    picks,
    teams,
    /** Who takes turns. */
    sides: sidesFor(names, teams),
    setTeamCount: (count: number) => {
      setCount(count);
      setPicks({});
    },
    /** Puts one player into another team; the others stay where they are. */
    move: (index: number, team: number) =>
      setPicks(
        pinTeams(
          names,
          teams.map((now, i) => (i === index ? team : now)),
        ),
      ),
    /** The same players in the same order, with new names. */
    rename: (renamed: readonly string[]) => {
      setPicks(pinTeams(renamed, teams));
      return sidesFor(renamed, teams);
    },
    /**
     * Other players: whoever stays keeps the team, new ones join the smallest. `before` holds the
     * old name of each, undefined for a new one.
     */
    replace: (players: readonly string[], before: readonly (string | undefined)[] = players) => {
      const next = carryTeams(names, teams, players, before, teamCount);
      setPicks(pinTeams(players, next));
      return sidesFor(players, next);
    },
  };
}

export type TimelineTeams = ReturnType<typeof useTimelineTeams>;
