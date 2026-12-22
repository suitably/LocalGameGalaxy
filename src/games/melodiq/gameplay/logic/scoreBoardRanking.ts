import type { UserProfile } from '../../types';
import { sortByScoreDesc } from '../../../../lib/utils/ranking';

export interface ScoreBoardHistoryEntry {
  score: number;
  date: string;
}

export interface ScoreBoardPlayer {
  config: UserProfile;
  score: number;
  history: ScoreBoardHistoryEntry[];
  isNewRecord: boolean;
  loadingHistory?: boolean;
  isRemote?: boolean;
}

export interface HistoricalEntry {
  name: string;
  score: number;
  date: string;
  hue: number;
}

const HISTORY_LIMIT = 50;

/** Current players, best score first. */
export const rankSession = (players: ScoreBoardPlayer[]): ScoreBoardPlayer[] =>
  sortByScoreDesc(players, (p) => p.score);

/**
 * All-time list across every player's stored history. Players without history
 * (remote sync, first play) contribute their current score so they still appear.
 */
export const buildHistoricalRanking = (
  players: ScoreBoardPlayer[],
  now: Date = new Date(),
): HistoricalEntry[] => {
  const entries: HistoricalEntry[] = [];
  for (const p of players) {
    if (p.history && p.history.length > 0) {
      for (const h of p.history) {
        entries.push({ name: p.config.name, score: h.score, date: h.date, hue: p.config.hue });
      }
    } else {
      entries.push({
        name: p.config.name,
        score: p.score,
        date: now.toISOString(),
        hue: p.config.hue,
      });
    }
  }
  return sortByScoreDesc(entries, (e) => e.score).slice(0, HISTORY_LIMIT);
};

/**
 * Whether a singer gets a scoreboard row. A phone that only watches (hidden: its mic is off, or the
 * host does not list it) has one only for points it sang before, never a row with 0 points.
 */
export const isOnScoreBoard = (
  config: { isRemote?: boolean; hidePitch?: boolean },
  score: number,
): boolean => score > 0 || !(config.isRemote && config.hidePitch);

/** A scoreboard row without history (live scores, no stored results). */
export const toScoreBoardRow = (
  p: { config: ScoreBoardPlayer['config'] & { isRemote?: boolean }; score: number },
  score: number = p.score,
): ScoreBoardPlayer => ({
  config: p.config,
  score,
  history: [],
  isNewRecord: false,
  isRemote: p.config.isRemote,
});

/**
 * Rows the final scoreboard shows. A passive screen (TV, follower) shows what the host sent,
 * because only the host stores history and records; a host shows its own results first.
 * Without either, the live scores of `fallback` are shown.
 */
export const pickResults = (
  ctx: {
    isPassive: boolean;
    results: ScoreBoardPlayer[];
    passiveResults?: ScoreBoardPlayer[];
  },
  fallback: ScoreBoardPlayer[],
): ScoreBoardPlayer[] => {
  const own = ctx.results;
  const hosted = ctx.passiveResults ?? [];
  const [first, second] = ctx.isPassive ? [hosted, own] : [own, hosted];
  if (first.length > 0) return first;
  if (second.length > 0) return second;
  return fallback;
};
