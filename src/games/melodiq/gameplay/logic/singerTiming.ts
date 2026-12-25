/**
 * Whose latency counts and what the bot sings [ID: GAME-MELODIQ-SINGER-TIMING]
 *
 * Pure part of `useScoringEngine`: the latency a singer's pitch is dated back by, and the pitch of
 * the bot, the reference singer that hits every note.
 */
import { ULTRASTAR_PITCH_OFFSET } from '../../../../modules/music-score';
import type { Note } from '../../logic/songVocals';
import { activeNoteIndex, isRapNote } from './noteScoring';
import { BOT_PROFILE_ID, type PlayerConfig } from './sessionRoster';

export const isBot = (config: Pick<PlayerConfig, 'deviceId'>): boolean =>
  config.deviceId === BOT_PROFILE_ID;

/**
 * Latency (ms) of a singer: their own, plus the host's microphone latency for singers on the host's
 * microphones. A phone does not use them: its own calibration covers its microphone and the host's
 * speakers. The bot uses no microphone at all.
 */
export function singerLatencyMs(
  config: Pick<PlayerConfig, 'deviceId' | 'isRemote' | 'latency'>,
  hostMicLatencyMs: number,
): number {
  const own = config.latency || 0;
  return config.isRemote || isBot(config) ? own : own + hostMicLatencyMs;
}

/** MIDI note the bot sings at `beat`, or null in a pause. A rap note has no pitch: any voice hits it. */
export function botNoteAt(notes: readonly Note[], beat: number): number | null {
  const note = notes[activeNoteIndex(notes, beat)];
  if (!note) return null;
  return ULTRASTAR_PITCH_OFFSET + (isRapNote(note) ? 0 : note.pitch);
}
