/** Duets have more than one track; a solo song offers nothing to choose. */
export function isDuet(trackCount: number): boolean {
  return trackCount > 1;
}

/**
 * Value of the `track.select` remote command a phone sends so the host switches its singer to
 * another duet part (P1/P2); null when `trackIndex` is not a track of the song.
 */
export function trackSelectValue(
  trackIndex: number,
  trackCount: number,
): { trackIndex: number } | null {
  if (!Number.isInteger(trackIndex) || trackIndex < 0 || trackIndex >= trackCount) return null;
  return { trackIndex };
}

/** Window event the phone fires when the host reports the song's parts and the one its singer has. */
export const TRACK_ASSIGNED_EVENT = 'melodiq_track_assigned';

/** What the host's `songInfo` tells a phone: the song's part names and this phone's part. */
export interface TrackAssignment {
  tracks: string[];
  trackIndex: number;
  /** False while the phone's player is hidden (spectator); older hosts omit it. */
  singing: boolean;
}

/** Reads the host's `songInfo`; null without a valid part (e.g. a host that does not send one). */
export function parseAssignedTrack(data: Record<string, unknown>): TrackAssignment | null {
  const { trackIndex, tracks, singing } = data;
  if (!Array.isArray(tracks) || !tracks.every((t) => typeof t === 'string')) return null;
  if (typeof trackIndex !== 'number' || !Number.isInteger(trackIndex)) return null;
  if (trackIndex < 0 || trackIndex >= tracks.length) return null;
  return { tracks, trackIndex, singing: singing !== false };
}

/**
 * Whether the phone still has to tell the host that it only watches (`session.join_mode`): its mic
 * is off, but the host reports it singing. That is so right after the tap, in the next song and
 * for the new singer a guest phone gets after a reconnect.
 */
export function mustReportMicOff(micOff: boolean, assignment: TrackAssignment | null): boolean {
  return micOff && !!assignment?.singing;
}

/**
 * Part this phone still has to ask the host for: `desired` while the host reports another part
 * (e.g. right after a spectator joined and got a new singer on P1), otherwise null.
 */
export function pendingTrackRequest(
  desired: number | null,
  assignment: TrackAssignment | null,
): number | null {
  if (desired === null || !assignment || !assignment.singing) return desired;
  return assignment.trackIndex === desired ? null : desired;
}
