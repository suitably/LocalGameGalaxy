import { useCallback, useEffect, useMemo, useState } from 'react';
import { defaultPlayerNames } from '../../../lib/defaultPlayerName';
import { STORAGE_KEYS } from '../../../lib/storage';
import { useLobbyPlayers } from '../../../modules/player-management';
import type { SavedTimeline } from '../logic/savedTimeline';
import { MAX_TIMELINE_PLAYERS } from '../logic/timeline';
import {
  keepTimelineOptions,
  loadTimelineOptions,
  type TimelineOptions,
} from '../logic/timelineOptions';
import type { TimelineRules } from '../logic/types';
import { useDecadePlayers } from './useDecadePlayers';
import { useTimelineTeams } from './useTimelineTeams';

/** The players and options of the setup: those of the game that goes on, else the last ones. */
export function useTimelineSetup(saved: SavedTimeline | undefined) {
  const [first] = useState<TimelineOptions>(() => saved?.options ?? loadTimelineOptions());
  const [basics, setBasics] = useState(first);
  const lobby = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.TUNETRACE_PLAYERS,
    defaultPlayers: defaultPlayerNames(2),
    minPlayers: 1,
    maxPlayers: MAX_TIMELINE_PLAYERS,
  });
  const { players: seats, setPlayers } = lobby;
  const setNames = useCallback(
    (names: readonly string[]) =>
      setPlayers((now) => names.map((name) => now.find((p) => p.name === name) ?? { name })),
    [setPlayers],
  );
  // Another game may have changed the shared list of players since.
  useEffect(() => {
    if (saved) setNames(saved.names);
  }, [saved, setNames]);

  const names = useMemo(() => seats.map(({ name }) => name), [seats]);
  const { mode, target, startChips, pace } = basics;
  const teams = useTimelineTeams(names, mode === 'versus', first);
  const decade = useDecadePlayers(first.decade);
  const { teamCount, picks } = teams;
  const { marked } = decade;
  const options = useMemo<TimelineOptions>(
    () => ({ mode, target, startChips, pace, teamCount, picks, decade: marked }),
    [mode, target, startChips, pace, teamCount, picks, marked],
  );
  useEffect(() => void keepTimelineOptions(options), [options]);

  const rules: TimelineRules = mode === 'versus' ? { mode, target, startChips } : { mode };
  const change = (
    patch: Partial<Pick<TimelineOptions, 'mode' | 'target' | 'startChips' | 'pace'>>,
  ) => setBasics((now) => ({ ...now, ...patch }));

  return { lobby, names, setNames, teams, decade, rules, pace, options, change };
}
