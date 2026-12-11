import { useEffect, useRef, type RefObject } from 'react';
import { type MelodiqSessionHandle } from '../gameplay/MelodiqSession';
import { registerHostCommand } from '../logic/playbackActions';

/** Handles host commands (`callHostCommand`: phone remote commands) on the host device. */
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

    return registerHostCommand(({ command: rawCommand }) => {
      const command = rawCommand.toLowerCase();
      const current = latest.current;
      if (command === 'play' || command === 'pause' || command === 'toggle') {
        if (current.hasSelectedSong) {
          sessionRef.current?.togglePlay();
        } else if (current.queueLength > 0) {
          current.playNext();
        }
      } else if (command === 'next') {
        current.playNext();
      }
    });
  }, [isClient, sessionRef]);
}
