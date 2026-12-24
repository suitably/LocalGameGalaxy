import { useState, useEffect, useCallback, useRef, type RefObject } from 'react';
import { inviteOrigin } from '../../../lib/inviteOrigin';
import { STORAGE_KEYS } from '../../../lib/storage';
import { getHelperToken, getHelperUrl } from '../../../lib/companion/companionSettings';
import type { Song, SongMeta } from '../db';
import { withAbsoluteMediaUrls } from '../logic/tvMediaTransfer';
import { loadTvSettings, pickTvSettings, type SettingsState } from './settingsStorage';
import { SESSION_RESULTS_EVENT, SESSION_RESULTS_MESSAGE } from '../logic/tvSessionResults';
import { QUEUE_UPDATE_MESSAGE, toTvQueue, type TvQueueEntry } from '../logic/tvQueue';
import { useMelodiqQrInvite } from './useMelodiqInvite';
import { useTvScreenClients } from './useTvScreenClients';
import type { TvRemoteCommand } from '../logic/tvCommands';
import { COMPANION_SETTINGS_EVENT } from '../../../lib/companion/companionSettingsEvents';
import { readStringList } from '../logic/persistedState';

export interface TVEvent {
  type: string;
  payload?: unknown;
  timestamp: number;
}

interface TVSessionInfo {
  partyId?: string;
  activeTrackerUrls?: string[];
  baseUrl?: string;
}

interface TVModeOptions extends TVSessionInfo {
  /** The host's song queue, mirrored to the TV (it shows the next song). */
  queue?: readonly TvQueueEntry[];
}

/**
 * Mirrors the host's queue to the TV: on every change while a TV is connected, and through the
 * returned `sendQueue` when a TV (re)announces itself. A cast TV shares neither this device's
 * storage nor its channels, so this is how it learns the next song.
 */
function useTvQueueMirror(
  queue: readonly TvQueueEntry[] | undefined,
  isTVConnected: boolean,
  sendRef: RefObject<(type: string, payload?: unknown) => void>,
): () => void {
  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const sendQueue = useCallback(() => {
    if (queueRef.current) {
      sendRef.current(QUEUE_UPDATE_MESSAGE, { queue: toTvQueue(queueRef.current) });
    }
  }, [sendRef]);

  useEffect(() => {
    if (isTVConnected) sendQueue();
  }, [isTVConnected, queue, sendQueue]);

  return sendQueue;
}

/** Calls `forward` with the `detail` of every `eventName` CustomEvent on `window`. */
function useWindowEventForward(eventName: string, forward: (detail: unknown) => void): void {
  const forwardRef = useRef(forward);
  useEffect(() => {
    forwardRef.current = forward;
  });
  useEffect(() => {
    const handle = (e: Event) => forwardRef.current((e as CustomEvent<unknown>).detail);
    window.addEventListener(eventName, handle);
    return () => window.removeEventListener(eventName, handle);
  }, [eventName]);
}

export const useTVMode = (sessionInfo?: TVModeOptions) => {
  const queue = sessionInfo?.queue;
  const [lastEvent, setLastEvent] = useState<TVEvent | null>(null);

  const sessionInfoRef = useRef(sessionInfo);
  useEffect(() => {
    sessionInfoRef.current = sessionInfo;
  }, [sessionInfo]);

  const roomUrlRef = useRef<string | null>(null);
  const getLatestSessionInfo = useCallback(() => {
    const currentTrackers = sessionInfoRef.current?.activeTrackerUrls?.length
      ? sessionInfoRef.current.activeTrackerUrls
      : readStringList(STORAGE_KEYS.MELODIQ_TRACKER_URLS);
    return {
      partyId: sessionInfoRef.current?.partyId || '',
      trackerUrls: currentTrackers,
      baseUrl: sessionInfoRef.current?.baseUrl || inviteOrigin(),
      roomUrl: roomUrlRef.current,
    };
  }, []);

  // Forward ref to sendMessage so handlers defined prior can use it
  const sendMessageRef = useRef<(type: string, payload?: unknown) => void>(() => {});

  // TVs that joined the party over the network (`?role=screen`); the handler is set below
  const screenMessageRef = useRef<(type: string, payload?: unknown) => void>(() => {});
  const {
    isConnected: isScreenConnected,
    send: sendToScreens,
    sendSessionInfo: sendInfoToScreens,
    disconnect: disconnectScreens,
    forgetSong: forgetScreenSong,
    sendSongMedia: sendSongMediaToScreens,
  } = useTvScreenClients((type, payload) => screenMessageRef.current(type, payload));
  const isTVConnected = isScreenConnected;
  // The TV cannot build this link itself: it does not know the room key
  const { roomUrl } = useMelodiqQrInvite(isTVConnected);
  useEffect(() => {
    roomUrlRef.current = roomUrl;
  }, [roomUrl]);
  // Without any TV the host plays the song itself (or the next ones): a screen that joins later
  // must not get the song the TV had, the "TV connected" path sends the current one
  useEffect(() => {
    if (!isTVConnected) forgetScreenSong();
  }, [isTVConnected, forgetScreenSong]);

  const sendQueue = useTvQueueMirror(queue, isTVConnected, sendMessageRef);

  const sendSessionInfo = useCallback(() => {
    const info = getLatestSessionInfo();
    if (info.partyId) {
      sendInfoToScreens(info);
    }
  }, [getLatestSessionInfo, sendInfoToScreens]);

  // Unified Message Handler
  const handleMessage = useCallback(
    (type: string, payload?: unknown) => {
      setLastEvent({ type, payload, timestamp: Date.now() });

      if (type === 'TV_READY' || type === 'PONG') {
        sendSessionInfo();
        sendMessageRef.current('SETTINGS_UPDATE', loadTvSettings());
        sendQueue();
      }
    },
    [sendSessionInfo, sendQueue],
  );
  useEffect(() => {
    screenMessageRef.current = handleMessage;
  }, [handleMessage]);

  // Settings changes the TV uses go to the network screens
  useWindowEventForward(COMPANION_SETTINGS_EVENT, (detail) => {
    const payload = pickTvSettings((detail ?? {}) as Partial<SettingsState>);
    if (Object.keys(payload).length === 0) return;
    sendToScreens({ type: 'SETTINGS_UPDATE', payload });
  });

  // Unified Sender
  const sendMessage = useCallback(
    (type: string, payload?: unknown) => sendToScreens({ type, payload }),
    [sendToScreens],
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  // Stream the host's session results (scoreboard) to the TV
  useWindowEventForward(SESSION_RESULTS_EVENT, (detail) =>
    sendMessageRef.current(SESSION_RESULTS_MESSAGE, detail),
  );

  // Re-sync session info whenever TV connects, host session info changes or the room is opened
  useEffect(() => {
    if (isTVConnected) {
      sendSessionInfo();
    }
  }, [
    isTVConnected,
    sendSessionInfo,
    sessionInfo?.partyId,
    sessionInfo?.activeTrackerUrls,
    roomUrl,
  ]);

  /**
   * Resolves false when the TV did not get the song: a newer one took over while its files were
   * sent, or `isWanted` says that the host has moved on.
   */
  const playSongOnTV = useCallback(
    async (
      songId: string,
      song?: Song | SongMeta,
      currentTime?: number,
      isWanted: () => boolean = () => true,
    ): Promise<boolean> => {
      // Network screens cannot open this device's files, so they travel first
      if (song && !(await sendSongMediaToScreens(song))) return false;
      if (!isWanted()) return false;
      const songData = song && withAbsoluteMediaUrls(song, getHelperUrl(), getHelperToken());
      // Without the session: every screen has it from `HOST_SESSION_INFO`, and not every one the
      // same (`roomUrl`)
      sendMessage('PLAY_SONG', { songId, songData, currentTime: currentTime || 0 });
      return true;
    },
    [sendMessage, sendSongMediaToScreens],
  );

  const stopSongOnTV = useCallback(() => {
    sendMessage('STOP_SONG');
  }, [sendMessage]);

  const sendRemoteCommand = useCallback(
    (cmd: TvRemoteCommand) => {
      sendMessage('REMOTE_COMMAND', cmd);
    },
    [sendMessage],
  );

  // Game state to the TV, already built, throttled and encoded by useHostStateStream
  const sendGameUpdate = useCallback(
    (state: unknown) => sendMessage('GAME_STATE', state),
    [sendMessage],
  );

  const disconnectTV = useCallback(() => {
    // The TV hears nothing more, so it must not keep an invite into a room that may close
    sendInfoToScreens({ ...getLatestSessionInfo(), roomUrl: null });
    disconnectScreens();
  }, [disconnectScreens, getLatestSessionInfo, sendInfoToScreens]);

  return {
    isTVConnected,
    lastEvent,
    playSongOnTV,
    stopSongOnTV,
    sendRemoteCommand,
    sendGameUpdate,
    disconnectTV,
    sendSessionInfo,
  };
};
