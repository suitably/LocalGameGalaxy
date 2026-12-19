/**
 * What the host does with a phone's playback command (#1025). `play` and `pause` are idempotent:
 * they set the requested state, so a phone whose view of the host is stale (it still shows
 * "paused" while the song already runs) cannot pause the song with a `play` tap. Only `toggle`
 * flips the current state.
 */

/** The host's playback state as the command needs it. */
export interface HostPlaybackSnapshot {
  /** A song is loaded in the host's session. */
  hasSelectedSong: boolean;
  /** The session plays (false while paused, paused for the score board, or not started). */
  isPlaying: boolean;
  /** Songs waiting in the queue. */
  queueLength: number;
}

/** `toggle`: call the session's togglePlay; `play_next`: start the next queued song. */
export type HostPlaybackAction = 'toggle' | 'play_next' | 'none';

export function hostPlaybackActionFor(
  command: string,
  { hasSelectedSong, isPlaying, queueLength }: HostPlaybackSnapshot,
): HostPlaybackAction {
  switch (command.toLowerCase()) {
    case 'play':
      if (hasSelectedSong) return isPlaying ? 'none' : 'toggle';
      return queueLength > 0 ? 'play_next' : 'none';
    case 'pause':
      return hasSelectedSong && isPlaying ? 'toggle' : 'none';
    case 'toggle':
      if (hasSelectedSong) return 'toggle';
      return queueLength > 0 ? 'play_next' : 'none';
    case 'next':
      return 'play_next';
    default:
      return 'none';
  }
}
