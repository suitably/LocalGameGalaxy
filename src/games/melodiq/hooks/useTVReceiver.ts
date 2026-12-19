import { useState, useEffect, useCallback, useRef } from 'react';
import { type Song } from '../db';
import { type PassiveGameState } from '../types';
import { useMelodiqSettings } from './settingsContextCore';
import { TvMediaAssembler, type TvMediaManifest } from '../logic/tvMediaTransfer';
import type { TvControlMessage } from '../logic/syncChannels';
import { shouldRenderTvState } from '../logic/hostStateStream';
import { parseTvQueue, QUEUE_UPDATE_MESSAGE, type TvQueueEntry } from '../logic/tvQueue';
import { TV_GAME_STATE_EVENT } from '../gameplay/logic/windowEvents';
import { callTvPlaybackCommand, registerTvSongEnded } from '../logic/playbackActions';
import { parseTvRemoteCommand } from '../logic/tvCommands';
import {
  parseTvSessionResults,
  SESSION_RESULTS_MESSAGE,
  type TvSessionResults,
} from '../logic/tvSessionResults';
import { useTvScreenLink } from './useTvScreenLink';
import {
  mergeHostSessionInfo,
  tvScreenSessionFromUrl,
  type TvScreenSession,
} from '../logic/tvScreen';
import { parseGameUrlParams } from '../../../modules/sharing';

export interface TVMessagePayload {
  songData?: Song;
  currentTime?: number;
  command?: string;
  value?: unknown;
  /** `HOST_SESSION_INFO` again inside `PLAY_SONG` (`mergeHostSessionInfo` reads it). */
  sessionInfo?: unknown;
  [key: string]: unknown;
}

export const useTVReceiver = () => {
  const { applyRemoteSettings } = useMelodiqSettings();

  const [activeSong, setActiveSong] = useState<(Song & { initialTime?: number }) | null>(null);
  const [passiveState, setPassiveState] = useState<PassiveGameState | null>(null);
  const renderedStateRef = useRef<{ state: PassiveGameState | null; at: number }>({
    state: null,
    at: 0,
  });
  const [downloadingSong, setDownloadingSong] = useState<{ title: string; artist: string } | null>(
    null,
  );

  // From the page URL and the host's `HOST_SESSION_INFO` only, never from storage: a remote
  // screen has none
  const [sessionInfo, setSessionInfo] = useState<TvScreenSession>(() =>
    tvScreenSessionFromUrl(parseGameUrlParams(), window.location.origin),
  );

  /** The host's scoreboard of the last finished song (see `tvSessionResults.ts`). */
  const [sessionResults, setSessionResults] = useState<TvSessionResults | null>(null);
  // null until the host sends one (`QUEUE_UPDATE`); the TV shows an empty queue until then
  const [queue, setQueue] = useState<TvQueueEntry[] | null>(null);

  const mediaRef = useRef(new TvMediaAssembler());

  const updateSessionInfo = useCallback((info?: unknown) => {
    if (info) setSessionInfo((prev) => mergeHostSessionInfo(prev, info));
  }, []);

  // The handler is installed by the effect below
  const handleMessageRef = useRef<(type: string, payload?: TVMessagePayload) => void>(() => {});
  // The messages from the host over WebRTC (the only transport)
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
      if (!payload && type !== 'STOP_SONG') return;

      if (type === 'HOST_SESSION_INFO' && payload) {
        updateSessionInfo(payload);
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
          callTvPlaybackCommand(cmd.command);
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
      }
    };

    handleMessageRef.current = handleMessage;
    // This TV's own session ended the song: the host decides what comes next
    const unregisterSongEnded = registerTvSongEnded(() =>
      sendToHostRef.current({ type: 'SONG_ENDED' }),
    );

    return () => {
      handleMessageRef.current = () => {};
      unregisterSongEnded();
    };
  }, [applyRemoteSettings, updateSessionInfo]);

  return {
    activeSong,
    setActiveSong,
    passiveState,
    /** The page was opened with a screen route; otherwise it has no host to talk to. */
    hasScreenRoute: sessionInfo.partyId !== '',
    isConnected: screenLink.state.kind === 'connected',
    screenLink: screenLink.state,
    downloadingSong,
    sessionInfo,
    sessionResults,
    queue,
  };
};
