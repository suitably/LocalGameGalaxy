/**
 * Stores the results of the run that just finished and reads the song's leaderboard (#699) and
 * practice bests (#899). Mount it with the results screen: it saves once per mount. Saving the
 * same run twice (React strict mode calls the initialiser twice) changes nothing, because a run
 * replaces an entry only when it beats it.
 */
import { useState } from 'react';
import { getOrCreatePlayerName } from '../../../features/party/logic/playerName';
import { songKeyOf } from '../pult/logic/pultSong';
import type { StageEngine } from './engine/StageEngine';
import { isFreshBest, practiceBests, type PracticeRow } from './logic/practiceBests';
import {
  leaderboard,
  playerKey,
  resultModeOf,
  runResults,
  saveResults,
  type RankedResult,
  type ResultMode,
  type SongResult,
} from './logic/songResults';

export interface SongResultsView {
  /** Where this run was kept: `perform` (leaderboard), `practice` (practice bests) or nowhere. */
  kept: ResultMode | null;
  board: RankedResult[];
  /** `playerKey`s whose stored best is the run that just finished (or ties it). */
  fresh: ReadonlySet<string>;
  practice: PracticeRow[];
  /** What this run stored (for marking new practice bests). */
  runs: SongResult[];
}

function storeRun(engine: StageEngine): SongResultsView {
  const song = engine.song;
  if (!song) return { kept: null, board: [], fresh: new Set(), practice: [], runs: [] };
  const key = songKeyOf(song);
  const runs = runResults(engine, { key, title: song.title }, getOrCreatePlayerName(), Date.now());
  const stored = saveResults(runs);
  const board = leaderboard(stored, key);
  const fresh = new Set(board.filter((b) => isFreshBest(b, runs)).map(playerKey));
  const kept = runs.length ? resultModeOf(engine) : null;
  return { kept, board, fresh, practice: practiceBests(stored, key), runs };
}

export function useSongResults(engine: StageEngine): SongResultsView {
  const [view] = useState(() => storeRun(engine));
  return view;
}
