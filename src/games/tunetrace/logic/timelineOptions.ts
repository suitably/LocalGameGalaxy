/**
 * What the setup of the game with timelines offers and remembers on this device
 * [ID: GAME-TUNETRACE-TIMELINE-OPTIONS]
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { isRecord } from '../../../lib/utils/isRecord';
import { START_CHIPS } from './chips';
import { CLIPS, TURN_LIMITS, UNHURRIED, type Pace } from './pace';
import { TEAM_COUNTS, type TeamPicks } from './teams';
import type { TimelineRules } from './types';

/** Songs on the timeline that win. */
export const TARGETS = [5, 7, 10, 15] as const;

/** Every choice of the setup except the playlists and the players. */
export interface TimelineOptions {
  mode: TimelineRules['mode'];
  target: number;
  /** Null for a game without chips. */
  startChips: number | null;
  pace: Pace;
  /** 0 without teams. */
  teamCount: number;
  picks: TeamPicks;
  /** Names of the players for whom the right decade is enough. */
  decade: readonly string[];
}

export const DEFAULT_OPTIONS: TimelineOptions = {
  mode: 'versus',
  target: 10,
  startChips: null,
  pace: UNHURRIED,
  teamCount: 0,
  picks: {},
  decade: [],
};

const oneOf = (list: readonly unknown[], v: unknown) => list.includes(v);

export const isTimelineOptions = (v: unknown): v is TimelineOptions =>
  isRecord(v) &&
  oneOf(['versus', 'together'], v.mode) &&
  oneOf(TARGETS, v.target) &&
  oneOf([null, ...START_CHIPS], v.startChips) &&
  isRecord(v.pace) &&
  oneOf(CLIPS, v.pace.clipSeconds) &&
  oneOf(TURN_LIMITS, v.pace.turnSeconds) &&
  oneOf(TEAM_COUNTS, v.teamCount) &&
  isRecord(v.picks) &&
  Object.values(v.picks).every((team) => typeof team === 'number') &&
  Array.isArray(v.decade) &&
  v.decade.every((name) => typeof name === 'string');

/** The choices of the last game. */
export const loadTimelineOptions = (): TimelineOptions =>
  storage.getValidated(STORAGE_KEYS.TUNETRACE_TIMELINE_OPTIONS, isTimelineOptions, DEFAULT_OPTIONS);

export const keepTimelineOptions = (options: TimelineOptions): boolean =>
  storage.setJson(STORAGE_KEYS.TUNETRACE_TIMELINE_OPTIONS, options);
