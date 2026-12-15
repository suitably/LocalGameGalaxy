import { useState, useEffect, useCallback, useRef } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getHelperToken, getHelperUrl } from '../../../lib/companion/companionSettings';
import type { Song, SongMeta } from '../db';
import { withAbsoluteMediaUrls } from '../logic/tvMediaTransfer';
import { loadTvSettings, pickTvSettings, type SettingsState } from './settingsStorage';
import { useMultiChannelSync } from '../../../modules/sync';
import { TV_CONTROL_SYNC, type TvControlMessage } from '../logic/syncChannels';
import { useWindowEventForward } from './useWindowEventForward';
import { SESSION_RESULTS_EVENT, SESSION_RESULTS_MESSAGE } from '../logic/tvSessionResults';
import type { TvQueueEntry } from '../logic/tvQueue';
import { useTvQueueMirror } from './useTvQueueMirror';
import { useTvScreenClients } from './useTvScreenClients';
import type { TvRemoteCommand } from '../logic/tvCommands';
import { COMPANION_SETTINGS_EVENT } from '../../../lib/companion/companionSettingsEvents';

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

export const useTVMode = (sessionInfo?: TVModeOptions) => {
  const queue = sessionInfo?.queue;
  /** A TV window on this device answered; network screens: `useTvScreenClients`. */
  const [isLocalTvConnected, setIsTVConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<TVEvent | null>(null);

  const sessionInfoRef = useRef(sessionInfo);
  useEffect(() => {
    sessionInfoRef.current = sessionInfo;
  }, [sessionInfo]);

  const getLatestSessionInfo = useCallback(() => {
    const currentPartyId =
      sessionInfoRef.current?.partyId || storage.get(STORAGE_KEYS.MELODIQ_PARTY_ID);
    const currentTrackers = sessionInfoRef.current?.activeTrackerUrls?.length
      ? sessionInfoRef.current.activeTrackerUrls
      : storage.getJson<string[]>(STORAGE_KEYS.MELODIQ_TRACKER_URLS, []);
    const currentBaseUrl =
      sessionInfoRef.current?.baseUrl ||
      storage.get(STORAGE_KEYS.MELODIQ_HOST_BASE_URL) ||
      (typeof window !== 'undefined' ? window.location.origin : '');

    return {
      partyId: currentPartyId && currentPartyId !== 'TV-MODE' ? currentPartyId : '',
      trackerUrls: currentTrackers,
      baseUrl: currentBaseUrl,
    };
  }, []);

  // Transports
  const tvWindowRef = useRef<Window | null>(null);
  /** Polls whether the popup TV window was closed; cleared on close, disconnect and unmount. */
  const tvWindowPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTvWindowPoll = useCallback(() => {
    if (tvWindowPollRef.current) clearInterval(tvWindowPollRef.current);
    tvWindowPollRef.current = null;
  }, []);
  useEffect(() => stopTvWindowPoll, [stopTvWindowPoll]);

  // Forward ref to sendMessage so handlers defined prior can use it
  const sendMessageRef = useRef<(type: string, payload?: unknown) => void>(() => {});

  // TVs that joined the party over the network (`?role=screen`); the handler is set below
  const screenMessageRef = useRef<(type: string, payload?: unknown) => void>(() => {});
  const {
    isConnected: isScreenConnected,
    send: sendToScreens,
    disconnect: disconnectScreens,
    forgetSong: forgetScreenSong,
    sendSongMedia: sendSongMediaToScreens,
  } = useTvScreenClients((type, payload) => screenMessageRef.current(type, payload));
  const isTVConnected = isLocalTvConnected || isScreenConnected;
  // Without any TV the host plays the song itself (or the next ones): a screen that joins later
  // must not get the song the TV had, the "TV connected" path sends the current one
  useEffect(() => {
    if (!isTVConnected) forgetScreenSong();
  }, [isTVConnected, forgetScreenSong]);

  const sendQueue = useTvQueueMirror(queue, isTVConnected, sendMessageRef);

  const sendSessionInfo = useCallback(() => {
    const info = getLatestSessionInfo();
    if (info.partyId) {
      sendMessageRef.current('HOST_SESSION_INFO', info);
    }
  }, [getLatestSessionInfo]);

  // Unified Message Handler
  const handleMessage = useCallback(
    (type: string, payload?: unknown, fromScreen = false) => {
      setLastEvent({ type, payload, timestamp: Date.now() });

      if (type === 'TV_READY' || type === 'PONG') {
        if (!fromScreen) setIsTVConnected(true);
        sendSessionInfo();
        sendMessageRef.current('SETTINGS_UPDATE', loadTvSettings());
        sendQueue();
      } else if (type === 'SONG_ENDED' && !fromScreen) {
        forgetScreenSong();
      }
    },
    [sendSessionInfo, sendQueue, forgetScreenSong],
  );
  useEffect(() => {
    screenMessageRef.current = (type, payload) => handleMessage(type, payload, true);
  }, [handleMessage]);

  // Broadcast channel to a TV window on this device (shared sync hook, no self-echo)
  const { publish: publishLocal } = useMultiChannelSync<TvControlMessage>({
    ...TV_CONTROL_SYNC,
    selfEcho: false,
    onMessage: ({ type, payload }) => handleMessage(type, payload),
  });

  // Check if a TV window is already open (ping)
  useEffect(() => {
    publishLocal({ type: 'PING' });
  }, [publishLocal]);

  // One fan-out for every TV transport: the local TV window (broadcast channel, optional) and
  // network screens
  const fanOut = useCallback(
    (msg: { type: string; payload?: unknown }, { local }: { local: boolean }) => {
      if (local) publishLocal(msg);
      sendToScreens(msg);
    },
    [publishLocal, sendToScreens],
  );

  // Settings changes the TV uses go to network screens (a TV window shares this
  // device's storage, so no local publish)
  useWindowEventForward(COMPANION_SETTINGS_EVENT, (detail) => {
    const payload = pickTvSettings((detail ?? {}) as Partial<SettingsState>);
    if (Object.keys(payload).length === 0) return;
    fanOut({ type: 'SETTINGS_UPDATE', payload }, { local: false });
  });

  // Unified Sender
  const sendMessage = useCallback(
    (type: string, payload?: unknown) => fanOut({ type, payload }, { local: true }),
    [fanOut],
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  // Stream the host's session results (scoreboard) to the TV
  useWindowEventForward(SESSION_RESULTS_EVENT, (detail) =>
    sendMessageRef.current(SESSION_RESULTS_MESSAGE, detail),
  );

  // Re-sync session info whenever TV connects or host session info changes
  useEffect(() => {
    if (isTVConnected) {
      sendSessionInfo();
    }
  }, [isTVConnected, sendSessionInfo, sessionInfo?.partyId, sessionInfo?.activeTrackerUrls]);

  const openTVWindow = useCallback(() => {
    if (tvWindowRef.current && !tvWindowRef.current.closed) {
      tvWindowRef.current.focus();
      return;
    }

    const width = 1280;
    const height = 720;
    const info = getLatestSessionInfo();
    const params = new URLSearchParams();
    if (info.partyId) params.set('party', info.partyId);
    if (info.baseUrl) params.set('baseUrl', info.baseUrl);
    const qs = params.toString() ? `?${params.toString()}` : '';

    const win = window.open(
      `/games/melodiq/tv${qs}`,
      'MelodiqTV',
      `width=${width},height=${height},menubar=no,toolbar=no,location=no,status=no`,
    );
    tvWindowRef.current = win;

    stopTvWindowPoll();
    tvWindowPollRef.current = setInterval(() => {
      if (win?.closed) {
        stopTvWindowPoll();
        setIsTVConnected(false);
        tvWindowRef.current = null;
      }
    }, 1000);
  }, [getLatestSessionInfo, stopTvWindowPoll]);

  const playSongOnTV = useCallback(
    async (songId: string, song?: Song | SongMeta, currentTime?: number) => {
      // Network screens cannot open this device's files, so they travel first
      if (song && !(await sendSongMediaToScreens(song))) return; // A newer song took over
      const songData = song && withAbsoluteMediaUrls(song, getHelperUrl(), getHelperToken());
      sendMessage('PLAY_SONG', {
        songId,
        songData,
        currentTime: currentTime || 0,
        sessionInfo: getLatestSessionInfo(),
      });
    },
    [sendMessage, getLatestSessionInfo, sendSongMediaToScreens],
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

  // Game state to the TV, already throttled and encoded by useHostGameUpdate
  const sendGameUpdate = useCallback(
    (state: unknown) => sendMessage('GAME_STATE', state),
    [sendMessage],
  );

  const disconnectTV = useCallback(() => {
    stopTvWindowPoll();
    disconnectScreens();
    // 1. Close Window if open
    if (tvWindowRef.current) {
      tvWindowRef.current.close();
      tvWindowRef.current = null;
    }

    setIsTVConnected(false);
  }, [stopTvWindowPoll, disconnectScreens]);

  return {
    isTVConnected,
    lastEvent,
    openTVWindow,
    playSongOnTV,
    stopSongOnTV,
    sendRemoteCommand,
    sendGameUpdate,
    disconnectTV,
    sendSessionInfo,
  };
};
