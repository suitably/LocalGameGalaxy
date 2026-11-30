/**
 * Best result per player and song, kept between visits, and the song's leaderboard (#699)
 * [ID: GAME-MELODIQ-NOTES-SONG-RESULTS]
 *
 * Only a full run counts for the leaderboard: perform mode, full speed, no loop. A whole-song
 * practice run (no loop, not learn mode) is kept too, one best per player, song and speed, and
 * shows apart from the leaderboard (#899). A song is identified by `songKeyOf` (the hash the pult
 * protocol uses), so a changed chart starts a new table. The stage judges every player, pults
 * included, so its device keeps the results of the whole party.
 */
import type { InstrumentKind } from '../../../../modules/music-score';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import type { StageMode } from '../engine/types';
import { accuracy, stars, type PlayerStats } from './judging';

/** Oldest results are dropped beyond this many, so the stored list stays small. */
export const MAX_RESULTS = 500;

export interface SongResult {
  songKey: string;
  title: string;
  /** Who played: a pult's or this device's party name; null for a numbered seat. */
  player: string | null;
  /** Seat number, the label when `player` is null. */
  seat: number;
  partName: string;
  inst: InstrumentKind;
  score: number;
  accuracy: number;
  stars: number;
  maxCombo: number;
  /** When this best result was played (ms since epoch). */
  at: number;
  /**
   * Set on a practice result only (#899): the speed it was played at (1 = full speed) and its
   * mode. A rated result has neither, like the entries stored before practice results existed.
   */
  speed?: number;
  mode?: PracticeMode;
}

/** The modes a practice result can have; learn mode waits for the player, so it is not kept. */
export type PracticeMode = Exclude<StageMode, 'learn'>;

export interface RankedResult extends SongResult {
  /** 1-based; players with the same score share a rank (1, 1, 3). */
  rank: number;
}

/** What a leaderboard shows of a ranked result: the stage's table and the pults' (#699). */
export type LeaderboardRow = Pick<RankedResult, 'rank' | 'player' | 'seat' | 'inst' | 'score'>;

export const toLeaderboardRow = ({
  rank,
  player,
  seat,
  inst,
  score,
}: RankedResult): LeaderboardRow => ({
  rank,
  player,
  seat,
  inst,
  score,
});

/** The engine fields a finished run is read from (`StageEngine` fits). */
export interface FinishedRun {
  mode: StageMode;
  speed: number;
  loop: unknown;
  players: {
    no: number;
    name?: string;
    remoteId?: string;
    part: { name: string };
    instrument: { kind: InstrumentKind };
    stats: PlayerStats;
  }[];
}

/** Whether a run is rated (stars, leaderboard): perform mode, full speed, no loop. */
export const isRatedRun = (run: Pick<FinishedRun, 'mode' | 'speed' | 'loop'>) =>
  run.mode === 'perform' && run.speed === 1 && !run.loop;

/** Whether a whole-song run is kept as a practice result: not rated, no loop, not learn mode. */
export const isPracticeRun = (run: Pick<FinishedRun, 'mode' | 'speed' | 'loop'>) =>
  !isRatedRun(run) && !run.loop && run.mode !== 'learn';

/** Whether a stored result is a practice result (rated results carry no speed). */
export const isPractice = (r: Pick<SongResult, 'speed'>) => r.speed !== undefined;

/** Identity of a player within a song: the name when known, else the seat. */
export const playerKey = (r: Pick<SongResult, 'player' | 'seat'>) =>
  r.player ? `name:${r.player.trim().toLowerCase()}` : `seat:${r.seat}`;

const sameEntry = (a: SongResult, b: SongResult) =>
  a.songKey === b.songKey && playerKey(a) === playerKey(b) && a.speed === b.speed;

/** Whether a run beats the stored best: more points, or as many with better accuracy. */
export const beats = (run: SongResult, best: SongResult) =>
  run.score > best.score || (run.score === best.score && run.accuracy > best.accuracy);

/**
 * Results of a finished run, one per player who played a note: rated ones for a rated run,
 * practice ones (with `speed` and `mode`) for a whole-song practice run, none otherwise.
 * `localName` names the player on this screen when there is exactly one.
 */
export function runResults(
  run: FinishedRun,
  song: { key: string; title: string },
  localName: string | null,
  at: number,
): SongResult[] {
  const rated = isRatedRun(run);
  if (!rated && !isPracticeRun(run)) return [];
  const practice = rated
    ? {}
    : { speed: Math.round(run.speed * 100) / 100, mode: run.mode as PracticeMode };
  const local = run.players.filter((p) => !p.remoteId);
  return run.players
    .filter((p) => p.stats.judged > 0)
    .map((p) => {
      const acc = accuracy(p.stats);
      const name = p.remoteId ? p.name : local.length === 1 ? localName : null;
      return {
        songKey: song.key,
        title: song.title,
        player: name?.trim() || null,
        seat: p.no,
        partName: p.part.name,
        inst: p.instrument.kind,
        score: p.stats.score,
        accuracy: acc,
        stars: stars(acc),
        maxCombo: p.stats.maxCombo,
        at,
        ...practice,
      };
    });
}

/** Stored list with the runs merged in (a run replaces a player's entry only when it beats it). */
export function mergeResults(stored: SongResult[], runs: SongResult[]): SongResult[] {
  let next = stored;
  for (const run of runs) {
    const i = next.findIndex((r) => sameEntry(r, run));
    if (i < 0) next = [...next, run];
    else if (beats(run, next[i])) next = next.map((r, j) => (j === i ? run : r));
  }
  if (next.length <= MAX_RESULTS) return next;
  // Practice results go first, so they never push a leaderboard entry out.
  return [...next]
    .sort((a, b) => Number(isPractice(a)) - Number(isPractice(b)) || b.at - a.at)
    .slice(0, MAX_RESULTS);
}

/** Rated entries of one song, best first: score, then accuracy, then who got there first. */
export function leaderboard(results: SongResult[], songKey: string): RankedResult[] {
  const sorted = results
    .filter((r) => r.songKey === songKey && !isPractice(r))
    .sort((a, b) => b.score - a.score || b.accuracy - a.accuracy || a.at - b.at);
  const ranked: RankedResult[] = [];
  sorted.forEach((r, i) => {
    const prev = ranked[i - 1];
    ranked.push({ ...r, rank: prev && prev.score === r.score ? prev.rank : i + 1 });
  });
  return ranked;
}

/** Practice bests of one song (#899): fastest speed first, then score, accuracy, earlier one. */
export const practiceBests = (results: SongResult[], songKey: string): SongResult[] =>
  results
    .filter((r) => r.songKey === songKey && isPractice(r))
    .sort(
      (a, b) =>
        (b.speed ?? 0) - (a.speed ?? 0) ||
        b.score - a.score ||
        b.accuracy - a.accuracy ||
        a.at - b.at,
    );

/** Identity of a practice best within a song: the player and the speed. */
export const practiceKey = (r: Pick<SongResult, 'player' | 'seat' | 'speed'>) =>
  `${playerKey(r)}@${r.speed}`;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Validates stored JSON (it may come from an older version or be edited by hand). */
export function parseResults(raw: unknown): SongResult[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is SongResult => {
    if (!v || typeof v !== 'object') return false;
    const r = v as Record<string, unknown>;
    return (
      isText(r.songKey) &&
      typeof r.title === 'string' &&
      (r.player === null || isText(r.player)) &&
      isNum(r.seat) &&
      typeof r.partName === 'string' &&
      isText(r.inst) &&
      isNum(r.score) &&
      isNum(r.accuracy) &&
      isNum(r.stars) &&
      isNum(r.maxCombo) &&
      isNum(r.at) &&
      // Entries from before #899 have no speed: they are rated runs at full speed.
      (r.speed === undefined
        ? r.mode === undefined
        : isNum(r.speed) && r.speed > 0 && (r.mode === 'practice' || r.mode === 'perform'))
    );
  });
}

let version = 0;
const listeners = new Set<() => void>();

/** Calls `fn` whenever `saveResults` stored something new; returns the unsubscribe. */
export function subscribeResults(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Grows with every stored change (for `useSyncExternalStore`). */
export const getResultsVersion = () => version;

export const readResults = (): SongResult[] =>
  parseResults(storage.getJson<unknown>(STORAGE_KEYS.MELODIQ_NOTES_RESULTS, []));

/** Stores the runs and returns the new list. */
export function saveResults(runs: SongResult[]): SongResult[] {
  const stored = readResults();
  if (!runs.length) return stored;
  const next = mergeResults(stored, runs);
  if (next !== stored) {
    storage.setJson(STORAGE_KEYS.MELODIQ_NOTES_RESULTS, next);
    version++;
    listeners.forEach((fn) => fn());
  }
  return next;
}
