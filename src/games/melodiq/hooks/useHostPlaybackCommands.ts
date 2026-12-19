import { useEffect, useRef, type RefObject } from 'react';
import { type MelodiqSessionHandle } from '../gameplay/MelodiqSession';
import { hostPlaybackActionFor } from '../logic/hostPlaybackCommand';
import { registerHostCommand } from '../logic/playbackActions';

/**
 * Handles host commands (`callHostCommand`: phone remote commands) on the host device. `play` and
 * `pause` set that state, only `toggle` flips it (`hostPlaybackActionFor`, #1025).
 */
export function useHostPlaybackCommands(
  isClient: boolean,
  hasSelectedSong: boolean,
  queueLength: number,
  sessionRef: RefObject<MelodiqSessionHandle | null>,
  playNext: () => void,
) {
  // The latest values: `playNext` closes over the queue and the selected song of this render, so a
  // listener bound once must not call an old copy (it would pop a stale queue).
  const latest = useRef({ hasSelectedSong, queueLength, playNext });
  useEffect(() => {
    latest.current = { hasSelectedSong, queueLength, playNext };
  });

  useEffect(() => {
    if (isClient) return; // Clients don't handle host commands locally

    return registerHostCommand(({ command }) => {
      const current = latest.current;
      const session = sessionRef.current;
      const action = hostPlaybackActionFor(command, {
        hasSelectedSong: current.hasSelectedSong,
        isPlaying: Boolean(session?.isPlaying),
        queueLength: current.queueLength,
      });
      if (action === 'toggle') session?.togglePlay();
      else if (action === 'play_next') current.playNext();
    });
  }, [isClient, sessionRef]);
}
