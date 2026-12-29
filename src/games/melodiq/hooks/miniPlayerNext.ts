import type { RefObject } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { Song, SongMeta } from '../db';
import type { MelodiqSessionHandle } from '../gameplay/MelodiqSession';
import type { TvRemoteCommand } from '../logic/tvCommands';
import type { QueueItem } from './queueContext';
import type { SelectSong } from './useSongSelection';
import { IDLE_PLAYBACK_STATE, type PlaybackState } from './usePlaybackReporting';

interface UseMiniPlayerNextArgs {
  sessionRef: RefObject<MelodiqSessionHandle | null>;
  queue: QueueItem[];
  popNext: () => QueueItem | null;
  setNowPlaying: (song: SongMeta | null) => void;
  selectedSong: Song | null;
  remoteSong: SongMeta | null;
  isTVConnected: boolean;
  isClient: boolean;
  currentView: string;
  sendClientCommand?: (command: string) => void;
  sendRemoteCommand: (command: TvRemoteCommand) => void;
  setRemoteSong: (song: SongMeta | null) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setFeedbackMessage: (msg: string | null) => void;
  waitingForDownloadText: string;
  onSelectSong: (...args: Parameters<SelectSong>) => void;
  onExitSession: (forceHome?: boolean) => void;
  onRestoreSession: () => void;
}

/** What `advanceQueue` does with the queue head. */
export type QueueAdvanceDecision = 'wait' | 'play' | 'stop';

/**
 * Pure decision: stop on `skipQueue`, wait for a downloading head, else try the next entry ('play'
 * still ends in a stop when `popNext` finds nothing; the queue snapshot may be stale for it).
 */
export function decideQueueAdvance(
  queue: readonly Pick<QueueItem, 'song'>[],
  opts: { skipQueue?: boolean; waitForDownload?: boolean } = {},
): QueueAdvanceDecision {
  if (opts.skipQueue) return 'stop';
  return opts.waitForDownload && queue[0]?.song.isDownloading ? 'wait' : 'play';
}

export interface AdvanceArgs {
  queue: readonly QueueItem[];
  popNext: () => QueueItem | null;
  onSelectSong: UseMiniPlayerNextArgs['onSelectSong'];
  setNowPlaying: (song: SongMeta | null) => void;
  setRemoteSong: (song: SongMeta | null) => void;
  /** Idle reset of the playback state; omitted where it cannot matter (no song left to play). */
  setPlaybackState?: (state: PlaybackState) => void;
  isTVConnected: boolean;
  sendRemoteCommand?: (command: TvRemoteCommand) => void;
  setFeedbackMessage?: (msg: string | null) => void;
  /** Translated text shown while the queue head is still downloading (see `waitForDownload`). */
  waitingForDownloadText?: string;
  /** Leaves the host session when the queue ends; omitted when there is none. */
  onExitSession?: (forceHome?: boolean) => void;
}

export interface AdvanceOptions {
  /** Ignore the queue and stop (session exit with `forceHome`). */
  skipQueue?: boolean;
  /** Do not start a downloading head, tell the user to wait instead. */
  waitForDownload?: boolean;
  /** Reset now playing / TV song / playback state on an empty queue (default true). */
  resetOnEmpty?: boolean;
  /** Tell a connected TV to stop on an empty queue (not needed when the TV song already ended). */
  stopTv?: boolean;
  /**
   * The ended TV song: drop it (TV song and now playing) before the next entry starts. A start
   * sets both again; if the next entry cannot start, nothing keeps pointing at the ended song.
   */
  clearRemoteSong?: boolean;
}

/**
 * The one "advance queue or stop" path: plays the next queue entry, or on an empty queue resets
 * the playing state (remote song, now playing, idle playback), optionally stops the TV and leaves
 * the session. Returns what happened.
 */
export function advanceQueue(a: AdvanceArgs, opts: AdvanceOptions = {}): QueueAdvanceDecision {
  const decision = decideQueueAdvance(a.queue, opts);
  if (decision === 'wait') {
    if (a.waitingForDownloadText) a.setFeedbackMessage?.(a.waitingForDownloadText);
    return decision;
  }
  if (opts.clearRemoteSong) {
    a.setRemoteSong(null);
    a.setNowPlaying(null);
  }
  const nextItem = decision === 'play' ? a.popNext() : null;
  if (nextItem) {
    // The entry goes along: it is back in the queue when its song cannot start
    a.onSelectSong(nextItem.song, true, nextItem.participants, undefined, undefined, nextItem);
    return 'play';
  }
  if (opts.resetOnEmpty !== false) {
    a.setNowPlaying(null);
    a.setRemoteSong(null);
    a.setPlaybackState?.(IDLE_PLAYBACK_STATE);
    if (opts.stopTv && a.isTVConnected) a.sendRemoteCommand?.({ command: 'NEXT' });
  }
  a.onExitSession?.();
  return 'stop';
}

/**
 * After a host session ended: plays the next queue entry, or leaves the session when the queue is
 * empty (or `skipQueue`). A connected TV still shows the ended song's results, so it is sent to
 * its idle screen.
 */
export function playNextOrExit(a: AdvanceArgs, skipQueue = false, waitForDownload = false) {
  const opts = { skipQueue, waitForDownload, stopTv: true };
  if (decideQueueAdvance(a.queue, opts) !== 'wait') storage.remove(STORAGE_KEYS.MELODIQ_SAVED_TIME);
  advanceQueue(a, opts);
}

/** Builds the MiniPlayer "next" handler: smart skip in the session, else advance the queue. */
export function createMiniPlayerNextHandler(a: UseMiniPlayerNextArgs) {
  return () => {
    if (a.isClient && a.sendClientCommand) {
      a.sendClientCommand('next');
      return;
    }

    if (a.selectedSong) {
      // Smart Skip: Delegate logic to Session
      if (a.sessionRef.current && a.sessionRef.current.handleNext()) {
        // Session handled it (paused for score).
        // Restore Session view so user sees the ScoreBoard (or so TV displays it)
        if (a.currentView !== 'Session' && !a.isTVConnected) {
          a.onRestoreSession();
        }
        return;
      }

      // If session didn't handle it (already showing scores or finished), play next song or exit
      playNextOrExit(a, false, true);
    } else if (a.remoteSong && a.isTVConnected) {
      // Nothing follows that would replace the TV song (PLAY_SONG): the TV is told to stop it
      advanceQueue({ ...a, onExitSession: undefined }, { waitForDownload: true, stopTv: true });
    } else {
      // Try to start from empty state: nothing to reset when the queue is empty
      advanceQueue(
        { ...a, onExitSession: undefined },
        { waitForDownload: true, resetOnEmpty: false },
      );
    }
  };
}
