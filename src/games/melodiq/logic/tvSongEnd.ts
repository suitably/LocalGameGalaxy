/** Who advances the queue when the TV reports `SONG_ENDED`, and when. */
export type TvSongEndAction =
  /** Nothing to do: no TV, or the host's own session decides (results, autoplay, manual next). */
  | { kind: 'ignore' }
  /** Remote-only song, manual autoplay: the queue waits for the host's "next". */
  | { kind: 'wait' }
  /** Remote-only song: play the next queue entry after `delaySeconds` (> 0). */
  | { kind: 'advance'; delaySeconds: number };

export interface TvSongEndInput {
  isTVConnected: boolean;
  /** The host runs its own session for the song (it shows the results and owns the queue). */
  hasHostSession: boolean;
  /** Singers are taking part in the song. */
  hasSingers: boolean;
  /** Autoplay delays in seconds; 0 means manual. */
  noPlayersDelay: number;
  withPlayersDelay: number;
}

/**
 * The host's own session end (`ScoreBoard` + `useScoreBoardAutoplay`) is the only path that
 * advances the queue while the host has a session. The TV's `SONG_ENDED` advances it only for a
 * song that runs on the TV alone, with the same autoplay rule (delay 0 = manual).
 */
export function decideTvSongEnd(input: TvSongEndInput): TvSongEndAction {
  if (!input.isTVConnected || input.hasHostSession) return { kind: 'ignore' };
  const delay = input.hasSingers ? input.withPlayersDelay : input.noPlayersDelay;
  return delay > 0 ? { kind: 'advance', delaySeconds: delay } : { kind: 'wait' };
}
