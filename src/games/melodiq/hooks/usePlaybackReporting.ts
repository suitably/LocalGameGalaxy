import { useCallback, useRef, useState } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { type Song } from '../db';
import type { HostStateUpdate } from '../logic/hostStateStream';

export interface PlaybackState {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  progress: number;
}

export const IDLE_PLAYBACK_STATE: PlaybackState = {
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  progress: 0,
};

/** One report of the scoring loop: the playback state plus the lazily built players. */
export type PlaybackReport = PlaybackState & Pick<HostStateUpdate, 'getPlayers'>;

/**
 * Tracks the local playback state for the UI (throttled to ~1/s) and persists the playback
 * position. Each report is first handed to `publish` (`useHostStateStream`), which sends the
 * game state to the TV and the phones.
 */
export function usePlaybackReporting(
  selectedSong: Song | null,
  publish?: (report: PlaybackReport) => void,
) {
  const [playbackState, setPlaybackState] = useState<PlaybackState>(IDLE_PLAYBACK_STATE);

  const lastUpdateRef = useRef<number>(0);
  const lastStorageRef = useRef<number>(0);

  const handlePlaybackUpdate = useCallback(
    (state: PlaybackReport) => {
      const now = Date.now();
      (window as unknown as { __melodiq_current_time?: number }).__melodiq_current_time =
        state.currentTime;

      publish?.(state);

      // Update isPlaying immediately (state change), but throttle progress updates to ~1/s
      setPlaybackState((prev) => {
        const isPlayingChanged = state.isPlaying !== prev.isPlaying;
        if (isPlayingChanged || now - lastUpdateRef.current > 1000) {
          lastUpdateRef.current = now;
          return state;
        }
        return prev;
      });

      if (selectedSong && state.currentTime > 0 && now - lastStorageRef.current > 1000) {
        storage.setJson(STORAGE_KEYS.MELODIQ_SAVED_TIME, {
          id: selectedSong.id,
          time: state.currentTime,
        });
        lastStorageRef.current = now;
      }
    },
    [selectedSong, publish],
  );

  return { playbackState, setPlaybackState, handlePlaybackUpdate };
}
