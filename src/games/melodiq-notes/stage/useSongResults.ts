/**
 * Stores the results of the run that just finished and reads the song's leaderboard (#699).
 * Mount it with the results screen: it saves once per mount. Saving the same run twice (React
 * strict mode calls the initialiser twice) changes nothing, because a run replaces an entry only
 * when it beats it.
 */
import { useState } from 'react';
import { getOrCreatePlayerName } from '../../../features/party/logic/playerName';
import { songKeyOf } from '../pult/logic/pultSong';
import type { StageEngine } from './engine/StageEngine';
import {
  isPractice,
  leaderboard,
  playerKey,
  practiceBests,
  practiceKey,
  runResults,
  saveResults,
  type RankedResult,
  type SongResult,
} from './logic/songResults';

export interface SongResultsView {
  /** Whether this run counted (perform mode, full speed, no loop). */
  counted: boolean;
  board: RankedResult[];
  /** `playerKey`s whose stored best is the run that just finished (or ties it). */
  fresh: ReadonlySet<string>;
  /** The song's practice bests, one per player and speed (#899). */
  practice: SongResult[];
  /** `practiceKey`s whose stored best is the run that just finished (or ties it). */
  freshPractice: ReadonlySet<string>;
}

const sameScore = (a: SongResult, b: SongResult) =>
  a.score === b.score && a.accuracy === b.accuracy;

function storeRun(engine: StageEngine): SongResultsView {
  const song = engine.song;
  if (!song)
    return { counted: false, board: [], fresh: new Set(), practice: [], freshPractice: new Set() };
  const key = songKeyOf(song);
  const runs = runResults(engine, { key, title: song.title }, getOrCreatePlayerName(), Date.now());
  const stored = saveResults(runs);
  const rated = runs.filter((r) => !isPractice(r));
  const practised = runs.filter(isPractice);
  const board = leaderboard(stored, key);
  const practice = practiceBests(stored, key);
  const fresh = new Set(
    board
      .filter((b) => rated.some((r) => playerKey(r) === playerKey(b) && sameScore(r, b)))
      .map(playerKey),
  );
  const freshPractice = new Set(
    practice
      .filter((b) => practised.some((r) => practiceKey(r) === practiceKey(b) && sameScore(r, b)))
      .map(practiceKey),
  );
  return { counted: rated.length > 0, board, fresh, practice, freshPractice };
}

export function useSongResults(engine: StageEngine): SongResultsView {
  const [view] = useState(() => storeRun(engine));
  return view;
}
