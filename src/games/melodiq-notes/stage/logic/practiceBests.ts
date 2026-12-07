/**
 * Practice bests of a song (#899): the stored practice entries grouped by player, one best per
 * speed, so the results screen shows the progress up the speed ladder (25 → 50 → 75 → 100 %).
 * [ID: GAME-MELODIQ-NOTES-PRACTICE-BESTS]
 */
import { playerKey, sameEntry, speedPercent, type SongResult } from './songResults';

export interface PracticeRow {
  /** `playerKey` of the player. */
  key: string;
  /** The player's latest practice best: name, seat and instrument of the row. */
  latest: SongResult;
  /** One best per speed, slowest first. */
  bests: SongResult[];
}

/** Players with practice bests for a song, the one who practised it last first. */
export function practiceBests(results: SongResult[], songKey: string): PracticeRow[] {
  const byPlayer = new Map<string, SongResult[]>();
  for (const r of results) {
    if (r.songKey !== songKey || r.mode !== 'practice') continue;
    byPlayer.set(playerKey(r), [...(byPlayer.get(playerKey(r)) ?? []), r]);
  }
  return [...byPlayer]
    .map(([key, entries]) => ({
      key,
      latest: entries.reduce((a, b) => (b.at > a.at ? b : a)),
      bests: [...entries].sort((a, b) => a.speed - b.speed),
    }))
    .sort((a, b) => b.latest.at - a.latest.at);
}

/** Speeds in whole percent that any row has a best at, slowest first: the table's columns. */
export const practiceSpeeds = (rows: PracticeRow[]): number[] =>
  [...new Set(rows.flatMap((r) => r.bests.map((b) => speedPercent(b.speed))))].sort(
    (a, b) => a - b,
  );

/** Whether a stored best is the one a run just set (or tied). */
export const isFreshBest = (stored: SongResult, runs: SongResult[]) =>
  runs.some(
    (r) => sameEntry(r, stored) && r.score === stored.score && r.accuracy === stored.accuracy,
  );
