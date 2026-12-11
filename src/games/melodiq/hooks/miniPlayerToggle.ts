import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { Song, SongMeta } from '../db';
import type { MelodiqSessionHandle } from '../gameplay/types';
import type { TvRemoteCommand } from '../logic/tvCommands';
import type { PlaybackState } from './usePlaybackReporting';

interface MiniPlayerToggleArgs {
  sessionRef: RefObject<MelodiqSessionHandle | null>;
  selectedSong: Song | null;
  remoteSong: SongMeta | null;
  isTVConnected: boolean;
  isPlaying: boolean;
  /** Phone client that may control playback: sends play/pause to the host. */
  clientTogglePlay?: () => void;
  /** Set while the song from before a page reload waits to be resumed. */
  onResumeRestored?: () => void;
  sendRemoteCommand: (command: TvRemoteCommand) => void;
  setPlaybackState: Dispatch<SetStateAction<PlaybackState>>;
  onRestoreSession: () => void;
  /** Nothing is selected: start the next song of the queue. */
  onNext: () => void;
}

/** Builds the play/pause handler of the MiniPlayer and of the header's background player. */
export function createMiniPlayerToggleHandler(a: MiniPlayerToggleArgs) {
  return () => {
    if (a.onResumeRestored) {
      a.onResumeRestored();
    } else if (a.clientTogglePlay) {
      a.clientTogglePlay();
    } else if (a.selectedSong) {
      a.sessionRef.current?.togglePlay();
      if (!a.isPlaying && !a.isTVConnected) {
        a.onRestoreSession();
      }
    } else if (a.remoteSong && a.isTVConnected) {
      a.setPlaybackState((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
      a.sendRemoteCommand({ command: a.isPlaying ? 'PAUSE' : 'RESUME' });
    } else {
      a.onNext();
    }
  };
}
