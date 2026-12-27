/**
 * Whether only the outro of a song is left [ID: GAME-MELODIQ-SONG-SUNG-OUT]
 *
 * "Next" then ends the song like its last second does (results, history, personal best). Before
 * that it only pauses for the score board, so a half-sung song leaves no low score behind (#1469).
 */
import type { Note } from '../../logic/songVocals';
import { isScoredNote } from './noteScoring';
import { sungBeat } from './pitchMatch';
import { isOnScoreBoard } from './scoreBoardRanking';
import type { PlayerConfig } from './sessionRoster';
import { singerLatencyMs } from './singerTiming';

export interface SongSinger {
  config: Pick<PlayerConfig, 'deviceId' | 'isRemote' | 'latency' | 'hidePitch'>;
  score: number;
  /** Notes of the part this singer sings now. */
  notes: readonly Note[];
}

/** Beat at which the last scored note ends, or null when a part has none (freestyle only). */
export function lastScoredBeat(notes: readonly Note[]): number | null {
  const ends = notes.filter(isScoredNote).map((n) => n.start + n.duration);
  return ends.length > 0 ? ends.reduce((a, b) => Math.max(a, b)) : null;
}

/**
 * True when every singer's last scored note has passed, dated back by the singer's latency like the
 * scoring does. Phones that only watch do not count. Without a single point there is nothing to
 * keep: a song opened or sought to its outro.
 */
export function isSongSungOut(
  singers: readonly SongSinger[],
  clock: { songTimeMs: number; hostMicLatencyMs: number; gapMs: number; beatDurationMs: number },
): boolean {
  const singing = singers.filter((s) => isOnScoreBoard(s.config, 0));
  if (!singing.some((s) => s.score > 0)) return false;
  return singing.every((s) => {
    const last = lastScoredBeat(s.notes);
    const latencyMs = singerLatencyMs(s.config, clock.hostMicLatencyMs);
    return last === null || sungBeat({ ...clock, latencyMs }) > last;
  });
}
