/**
 * The running game with timelines as this device keeps it for a reload
 * [ID: GAME-TUNETRACE-SAVED-TIMELINE]
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { isRecord } from '../../../lib/utils/isRecord';
import { isDated } from './gaps';
import { isTimelineOptions, type TimelineOptions } from './timelineOptions';
import type { DatedSong, Deck, Song, TimelineTurn } from './types';

export interface SavedTimeline {
  /** The turn in which the game was left. */
  turn: TimelineTurn;
  /** The playlists it draws from. */
  deckIds: readonly string[];
  /** The players in the order of their seats; with teams, `turn` does not tell it. */
  names: readonly string[];
  options: TimelineOptions;
}

const isText = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number';
const isListOf = <T>(v: unknown, isItem: (item: unknown) => item is T): v is T[] =>
  Array.isArray(v) && v.every(isItem);

const isSong = (v: unknown): v is Song =>
  isRecord(v) &&
  [v.title, v.artist, v.youtubeId].every(isText) &&
  (v.year === undefined || isText(v.year));
const isDatedSong = (v: unknown): v is DatedSong => isSong(v) && isDated(v);

const isSide = (v: unknown): v is { id: string } =>
  isRecord(v) &&
  isText(v.id) &&
  isText(v.name) &&
  (v.members === undefined || isListOf(v.members, isText));
const isPlayer = (v: unknown): v is { id: string } =>
  isSide(v) && 'songs' in v && isListOf(v.songs, isDatedSong);

const isChipTable = (v: unknown): boolean =>
  isRecord(v) &&
  isRecord(v.held) &&
  Object.values(v.held).every(isNumber) &&
  isListOf(v.discarded, isDatedSong);

const isVeto = (v: unknown): v is object => isRecord(v) && isText(v.playerId) && isNumber(v.gap);

/** What the phase of the turn reads. */
function hasPhase(v: Record<string, unknown>): boolean {
  if (v.phase === 'placing') return true;
  if (!isListOf(v.vetoes, isVeto)) return false;
  if (v.phase === 'vetoing') return isNumber(v.gap) && v.mode === 'versus' && v.chips !== null;
  return (
    v.phase === 'revealed' &&
    (v.gap === null || v.gap === 'late' || isNumber(v.gap)) &&
    isListOf(v.taken, isText)
  );
}

function isTurn(v: unknown): v is TimelineTurn {
  if (!isRecord(v) || !isSong(v.song) || !isNumber(v.round) || !isListOf(v.played, isText))
    return false;
  const isVersus = v.mode === 'versus';
  const hasTable = isVersus
    ? isNumber(v.target) && (v.chips === null || isChipTable(v.chips))
    : v.mode === 'together' && isNumber(v.lives) && isListOf(v.songs, isDatedSong);
  return (
    hasTable &&
    isListOf(v.players, isVersus ? isPlayer : isSide) &&
    v.players.some(({ id }) => id === v.playerId) &&
    hasPhase(v)
  );
}

export const isSavedTimeline = (v: unknown): v is SavedTimeline =>
  isRecord(v) &&
  isListOf(v.deckIds, isText) &&
  v.deckIds.length > 0 &&
  isListOf(v.names, isText) &&
  v.names.length > 0 &&
  isTimelineOptions(v.options) &&
  isTurn(v.turn);

/** Null without a game, or with one that cannot be read. */
export const loadSavedTimeline = (): SavedTimeline | null =>
  storage.getValidated(STORAGE_KEYS.TUNETRACE_TIMELINE_GAME, isSavedTimeline, null);

export const keepSavedTimeline = (saved: SavedTimeline): boolean =>
  storage.setJson(STORAGE_KEYS.TUNETRACE_TIMELINE_GAME, saved);

export const dropSavedTimeline = (): void => storage.remove(STORAGE_KEYS.TUNETRACE_TIMELINE_GAME);

/** The playlists of the game as they are now; null when one of them is gone. */
export function decksOf({ deckIds }: SavedTimeline, decks: readonly Deck[]): Deck[] | null {
  const found = decks.filter(({ id }) => deckIds.includes(id));
  return found.length === new Set(deckIds).size ? found : null;
}
