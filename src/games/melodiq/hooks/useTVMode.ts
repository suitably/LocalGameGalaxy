import { useState, useEffect, useCallback, useRef } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getHelperToken, getHelperUrl } from '../../../lib/companion/companionSettings';
import { canTryPresentation, currentScreenPlatform } from '../../../lib/secondScreen';
import type { Song, SongMeta } from '../db';
import { TvMediaSender, withAbsoluteMediaUrls } from '../logic/tvMediaTransfer';
import type { PresentationConnection } from './presentationTypes';
import { loadTvSettings, pickTvSettings, type SettingsState } from './settingsStorage';
import { useMultiChannelSync } from '../../../modules/sync';
import { TV_CONTROL_SYNC, type TvControlMessage } from '../logic/syncChannels';
import { createLogger } from '../../../lib/logger';
import { useWindowEventForward } from './useWindowEventForward';
import { SESSION_RESULTS_EVENT, SESSION_RESULTS_MESSAGE } from '../logic/tvSessionResults';
import type { TvQueueEntry } from '../logic/tvQueue';
import { useTvQueueMirror } from './useTvQueueMirror';
import { useTvScreenClients } from './useTvScreenClients';
import { usePresentationAvailability } from './usePresentationAvailability';

const log = createLogger('TVMode');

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

export const useTVMode = (sessionInfo?: TVModeOptions, onCastFailed?: () => void) => {
  const queue = sessionInfo?.queue;
  const onCastFailedRef = useRef(onCastFailed);
  useEffect(() => {
    onCastFailedRef.current = onCastFailed;
  }, [onCastFailed]);
  /** A TV window on this device or a cast TV answered; network screens: `useTvScreenClients`. */
  const [isLocalTvConnected, setIsTVConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<TVEvent | null>(null);
  const isPresentationAvailable = usePresentationAvailability();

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
  const presentationConnectionRef = useRef<PresentationConnection | null>(null);
  const mediaSenderRef = useRef(new TvMediaSender());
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
      } else if (type === 'MEDIA_ACK') {
        mediaSenderRef.current.onAck(
          Number((payload as { received?: unknown } | undefined)?.received),
        );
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

  // Settings changes the TV uses go to a cast TV and network screens (a TV window shares this
  // device's storage)
  useWindowEventForward('melodiq_settings_updated', (detail) => {
    const payload = pickTvSettings((detail ?? {}) as Partial<SettingsState>);
    if (Object.keys(payload).length === 0) return;
    sendToScreens({ type: 'SETTINGS_UPDATE', payload });
    if (presentationConnectionRef.current?.state !== 'connected') return;
    try {
      presentationConnectionRef.current.send(JSON.stringify({ type: 'SETTINGS_UPDATE', payload }));
    } catch (err) {
      console.error('Failed to send SETTINGS_UPDATE to PresentationConnection:', err);
    }
  });

  // Unified Sender
  const sendMessage = useCallback(
    (type: string, payload?: unknown) => {
      const msg = { type, payload };

      // Send via the local broadcast channel and to network screens
      publishLocal(msg);
      sendToScreens(msg);

      // Send via PresentationConnection
      if (
        presentationConnectionRef.current &&
        presentationConnectionRef.current.state === 'connected'
      ) {
        try {
          presentationConnectionRef.current.send(JSON.stringify(msg));
        } catch (e) {
          console.error('Failed to send to PresentationConnection:', e);
        }
      }
    },
    [publishLocal, sendToScreens],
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

  const setupPresentationConnection = useCallback(
    (connection: PresentationConnection) => {
      mediaSenderRef.current.reset();
      presentationConnectionRef.current = connection;

      connection.onconnect = () => {
        log.debug('Presentation connected');
        setIsTVConnected(true);
        sendSessionInfo();
      };

      connection.onclose = () => {
        log.debug('Presentation closed');
        mediaSenderRef.current.reset();
        setIsTVConnected(false);
        presentationConnectionRef.current = null;
      };

      connection.onterminate = () => {
        log.debug('Presentation terminated');
        mediaSenderRef.current.reset();
        setIsTVConnected(false);
        presentationConnectionRef.current = null;
      };

      connection.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          handleMessage(data.type, data.payload);
        } catch (e) {
          console.error('Failed to parse presentation message:', e);
        }
      };
    },
    [handleMessage, sendSessionInfo],
  );

  const startPresentation = useCallback(async () => {
    if (!window.PresentationRequest || !canTryPresentation(currentScreenPlatform())) {
      onCastFailedRef.current?.();
      return;
    }

    try {
      const request = new window.PresentationRequest(['/games/melodiq/tv']);
      const connection = await request.start();
      setupPresentationConnection(connection);
    } catch (error) {
      console.error('Presentation request failed:', error);
      // A dismissed device picker is not an error worth a message
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
        onCastFailedRef.current?.();
      }
    }
  }, [setupPresentationConnection]);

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
        // Only mark disconnected if NO presentation needs connection either
        if (
          !presentationConnectionRef.current ||
          presentationConnectionRef.current.state !== 'connected'
        ) {
          setIsTVConnected(false);
        }
        tvWindowRef.current = null;
      }
    }, 1000);
  }, [getLatestSessionInfo, stopTvWindowPoll]);

  const playSongOnTV = useCallback(
    async (songId: string, song?: Song | SongMeta, currentTime?: number) => {
      const connection = presentationConnectionRef.current;
      const casting = !!song && connection?.state === 'connected';
      // A cast TV and network screens cannot open this device's files, so they travel first
      const toCast = casting
        ? mediaSenderRef.current.send(song, (message) => connection.send(message))
        : true;
      const delivered = await Promise.all([toCast, song ? sendSongMediaToScreens(song) : true]);
      if (delivered.includes(false)) return; // A newer song took over
      // Screens that joined while the cast TV still loaded
      if (casting && !(await sendSongMediaToScreens(song))) return;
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
    (command: string, value?: unknown) => {
      sendMessage('REMOTE_COMMAND', { command, value });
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

    // 2. Terminate/Close Presentation
    if (presentationConnectionRef.current) {
      presentationConnectionRef.current.terminate(); // Terminate to stop receiver
      presentationConnectionRef.current = null;
    }

    setIsTVConnected(false);
  }, [stopTvWindowPoll, disconnectScreens]);

  return {
    isTVConnected,
    isPresentationAvailable,
    lastEvent,
    openTVWindow,
    startPresentation,
    playSongOnTV,
    stopSongOnTV,
    sendRemoteCommand,
    sendGameUpdate,
    disconnectTV,
    sendSessionInfo,
  };
};
