import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { assignTeams, pinTeams, sidesOf, type TeamPicks } from '../logic/teams';

/** The teams chosen in the setup (none with a `teamCount` of 0) and who is in which. */
export function useTimelineTeams(names: readonly string[]) {
  const { t } = useTranslation();
  const [teamCount, setCount] = useState(0);
  const [picks, setPicks] = useState<TeamPicks>({});
  const teams = assignTeams(names, picks, teamCount);

  const sidesFor = (players: readonly string[], teamOf: readonly number[]) =>
    sidesOf(players, teamOf, teamCount, (team) =>
      t('games.tunetrace.timeline.team', { number: team + 1 }),
    );

  return {
    teamCount,
    teams,
    /** One timeline each. */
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
    /** Other players: whoever stays keeps the team, new ones join the smallest. */
    replace: (players: readonly string[]) => {
      const next = assignTeams(players, pinTeams(names, teams), teamCount);
      setPicks(pinTeams(players, next));
      return sidesFor(players, next);
    },
  };
}

export type TimelineTeams = ReturnType<typeof useTimelineTeams>;
