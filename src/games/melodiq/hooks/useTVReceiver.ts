import { useState, useEffect, useCallback, useRef } from 'react';
import { type Song } from '../db';
import {
  type PassiveGameState,
  type PresentationConnection,
  type NavigatorWithPresentation,
} from '../types';
import { useMelodiqSettings } from './settingsContextCore';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { TvMediaAssembler, type TvMediaManifest } from '../logic/tvMediaTransfer';
import { useMultiChannelSync } from '../../../modules/sync';
import { TV_CONTROL_SYNC, type TvControlMessage } from '../logic/syncChannels';
import { shouldRenderTvState } from '../logic/hostStateStream';
import { parseTvQueue, QUEUE_UPDATE_MESSAGE, type TvQueueEntry } from '../logic/tvQueue';
import { TV_GAME_STATE_EVENT, TV_PLAYBACK_COMMAND_EVENT } from '../gameplay/logic/windowEvents';
import { parseTvRemoteCommand } from '../logic/tvCommands';
import {
  parseTvSessionResults,
  SESSION_RESULTS_MESSAGE,
  type TvSessionResults,
} from '../logic/tvSessionResults';
import { useTvScreenLink } from './useTvScreenLink';
import { parseMelodiqScreenRoute } from '../logic/tvScreen';
import { parseGameUrlParams } from '../../../modules/sharing';

export interface TVSessionPayload {
  partyId?: string;
  trackerUrls?: string[];
  baseUrl?: string;
}

export interface TVMessagePayload {
  songData?: Song;
  currentTime?: number;
  command?: string;
  value?: unknown;
  partyId?: string;
  trackerUrls?: string[];
  baseUrl?: string;
  sessionInfo?: TVSessionPayload;
  [key: string]: unknown;
}

export interface TVSessionInfo {
  partyId: string;
  activeTrackerUrls: string[];
  baseUrl: string;
}

export const useTVReceiver = () => {
  const { applyRemoteSettings } = useMelodiqSettings();

  const [activeSong, setActiveSong] = useState<(Song & { initialTime?: number }) | null>(null);
  const [passiveState, setPassiveState] = useState<PassiveGameState | null>(null);
  const renderedStateRef = useRef<{ state: PassiveGameState | null; at: number }>({
    state: null,
    at: 0,
  });
  const [isConnected, setIsConnected] = useState(false);
  const [downloadingSong, setDownloadingSong] = useState<{ title: string; artist: string } | null>(
    null,
  );

  const [sessionInfo, setSessionInfo] = useState<TVSessionInfo>(() => {
    let party = '';
    let base = '';
    try {
      const params = new URLSearchParams(window.location.search);
      party = params.get('party') || params.get('partyId') || '';
      base = params.get('baseUrl') || '';
    } catch {
      // Unparseable location.search: keep the empty defaults
    }
    const storedParty = storage.get(STORAGE_KEYS.MELODIQ_PARTY_ID);
    const storedBase =
      storage.get(STORAGE_KEYS.MELODIQ_HOST_BASE_URL) ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    const storedTrackers = storage.getJson<string[]>(STORAGE_KEYS.MELODIQ_TRACKER_URLS, []);

    return {
      partyId: party || (storedParty !== 'TV-MODE' ? storedParty : ''),
      baseUrl: base || storedBase,
      activeTrackerUrls: storedTrackers,
    };
  });

  /** The host's scoreboard of the last finished song (see `tvSessionResults.ts`). */
  const [sessionResults, setSessionResults] = useState<TvSessionResults | null>(null);
  // null until the host sends one; a TV window then reads the queue from shared storage
  const [queue, setQueue] = useState<TvQueueEntry[] | null>(null);

  const mediaRef = useRef(new TvMediaAssembler());

  const updateSessionInfo = useCallback((info?: TVSessionPayload) => {
    if (!info) return;
    setSessionInfo((prev) => {
      const nextPartyId = info.partyId && info.partyId !== 'TV-MODE' ? info.partyId : prev.partyId;
      const nextTrackers =
        Array.isArray(info.trackerUrls) && info.trackerUrls.length > 0
          ? info.trackerUrls
          : prev.activeTrackerUrls;
      const nextBaseUrl = info.baseUrl || prev.baseUrl;
      if (nextPartyId) storage.set(STORAGE_KEYS.MELODIQ_PARTY_ID, nextPartyId);
      if (nextBaseUrl) storage.set(STORAGE_KEYS.MELODIQ_HOST_BASE_URL, nextBaseUrl);
      if (nextTrackers.length > 0) storage.setJson(STORAGE_KEYS.MELODIQ_TRACKER_URLS, nextTrackers);
      return { partyId: nextPartyId, activeTrackerUrls: nextTrackers, baseUrl: nextBaseUrl };
    });
  }, []);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.MELODIQ_PARTY_ID && e.newValue && e.newValue !== 'TV-MODE') {
        setSessionInfo((prev) => ({ ...prev, partyId: e.newValue || prev.partyId }));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const [isScreenPage] = useState(() => parseMelodiqScreenRoute(parseGameUrlParams()) !== null);
  // Broadcast channel to the host on this device; the handler is installed by the effect below
  const handleMessageRef = useRef<(type: string, payload?: TVMessagePayload) => void>(() => {});
  const { publish: publishLocal } = useMultiChannelSync<TvControlMessage<TVMessagePayload>>({
    ...TV_CONTROL_SYNC,
    selfEcho: false,
    // A network screen takes the host's messages from the link only (a host on the same machine
    // would reach it twice); it still hears `SONG_ENDED` from its own session here
    onMessage: ({ type, payload }) => {
      if (!isScreenPage || type === 'SONG_ENDED') handleMessageRef.current(type, payload);
    },
  });
  // Network screen (`?role=screen`): the same messages from the host over WebRTC
  const sendToHostRef = useRef<(message: TvControlMessage) => void>(() => {});
  const screenLink = useTvScreenLink(
    (type, payload) => handleMessageRef.current(type, payload as TVMessagePayload | undefined),
    (chunk) => {
      const received = mediaRef.current.addChunk(chunk);
      if (received !== null) sendToHostRef.current({ type: 'MEDIA_ACK', payload: { received } });
    },
  );
  useEffect(() => {
    sendToHostRef.current = screenLink.send;
  }, [screenLink.send]);

  useEffect(() => {
    const stopSong = () => {
      setDownloadingSong(null);
      setActiveSong(null);
      setPassiveState(null);
      renderedStateRef.current = { state: null, at: 0 };
      setSessionResults(null);
    };

    const handleMessage = (type: string, payload?: TVMessagePayload) => {
      if (!payload && type !== 'PING' && type !== 'STOP_SONG' && type !== 'SONG_ENDED') return;

      if (type === 'HOST_SESSION_INFO' && payload) {
        updateSessionInfo(payload as TVSessionPayload);
      } else if (type === 'PLAY_SONG' && payload) {
        if (payload.sessionInfo) {
          updateSessionInfo(payload.sessionInfo);
        }
        if (payload.songData) {
          setDownloadingSong(null);
          setSessionResults(null);
          const song = mediaRef.current.applyTo(payload.songData as Song);
          setActiveSong((prev) => {
            if (prev && prev.id === song.id && payload.currentTime === undefined) {
              return prev;
            }
            return { ...song, initialTime: payload.currentTime || 0 };
          });
        }
      } else if (type === 'MEDIA_START' && payload) {
        mediaRef.current.start(payload as unknown as TvMediaManifest);
      } else if (type === 'MEDIA_END' && payload) {
        mediaRef.current.finish(payload.transferId as number);
      } else if (type === 'STOP_SONG') {
        stopSong();
      } else if (type === SESSION_RESULTS_MESSAGE) {
        setSessionResults(parseTvSessionResults(payload));
      } else if (type === 'REMOTE_COMMAND') {
        const cmd = parseTvRemoteCommand(payload);
        if (cmd?.command === 'WAIT_FOR_DOWNLOAD') {
          setActiveSong(null);
          setDownloadingSong({ title: cmd.value.title, artist: cmd.value.artist });
        } else if (cmd?.command === 'PAUSE' || cmd?.command === 'RESUME') {
          window.dispatchEvent(new CustomEvent(TV_PLAYBACK_COMMAND_EVENT, { detail: cmd.command }));
        } else if (cmd?.command === 'NEXT') {
          // The host has no further song to send: the TV does not keep playing the old one
          stopSong();
        }
      } else if (type === QUEUE_UPDATE_MESSAGE) {
        const next = parseTvQueue(payload);
        if (next) setQueue(next);
      } else if (type === 'SETTINGS_UPDATE' && payload) {
        applyRemoteSettings(payload);
      } else if (type === 'GAME_STATE' && payload) {
        const state = payload as unknown as PassiveGameState;
        // usePassiveSync takes every state from the event; React re-renders only for visible
        // changes (logic/hostStateStream.ts), not ~30 times a second
        window.dispatchEvent(new CustomEvent(TV_GAME_STATE_EVENT, { detail: payload }));
        const now = performance.now();
        const last = renderedStateRef.current;
        if (shouldRenderTvState(last.state, state, now - last.at)) {
          renderedStateRef.current = { state, at: now };
          setPassiveState(state);
        }
      } else if (type === 'PING') {
        publishLocal({ type: 'PONG' });
      } else if (type === 'SONG_ENDED') {
        // This TV's own session ended the song; a network screen tells the host
        sendToHostRef.current({ type: 'SONG_ENDED' });
      }
    };

    handleMessageRef.current = handleMessage;
    if (!isScreenPage) publishLocal({ type: 'TV_READY' });

    // Presentation API
    const nav = navigator as NavigatorWithPresentation;
    if (nav.presentation?.receiver) {
      nav.presentation.receiver.connectionList.then((list) => {
        list.connections.forEach((conn: PresentationConnection) => setupConnection(conn));
        list.onconnectionavailable = (evt: { connection: PresentationConnection }) =>
          setupConnection(evt.connection);
      });
    }

    function setupConnection(connection: PresentationConnection) {
      setIsConnected(true);
      connection.binaryType = 'arraybuffer';
      connection.onmessage = (event: MessageEvent) => {
        if (event.data instanceof ArrayBuffer) {
          const received = mediaRef.current.addChunk(event.data);
          if (received !== null) {
            connection.send(JSON.stringify({ type: 'MEDIA_ACK', payload: { received } }));
          }
          return;
        }
        try {
          const data = JSON.parse(event.data);
          handleMessage(data.type, data.payload);
        } catch (e) {
          console.error('Failed to parse presentation msg', e);
        }
      };
      connection.send(JSON.stringify({ type: 'TV_READY' }));
    }

    return () => {
      handleMessageRef.current = () => {};
    };
  }, [applyRemoteSettings, updateSessionInfo, publishLocal, isScreenPage]);

  return {
    activeSong,
    setActiveSong,
    passiveState,
    isConnected: isConnected || screenLink.state.kind === 'connected',
    screenLink: screenLink.state,
    downloadingSong,
    sessionInfo,
    sessionResults,
    queue,
  };
};
