/**
 * Host side of network TV screens [ID: HOOK-MELODIQ-TV-SCREENS]
 *
 * Screens are TVs that joined the party over WebRTC (`logic/tvScreen.ts`). A screen counts as a
 * connected TV once it sent `TV_READY` (or `PONG`) and until it leaves the party or the host
 * disconnects the TV. `send` reaches every ready screen; `onMessage` gets what screens send.
 * The song on the TV is remembered: a screen that joins or reloads during it gets it at the
 * host's position (after the song's local files, `useTvScreenMedia.ts`). Without a song it gets
 * `STOP_SONG`: it may have missed the end of one while its link was down (#1470). Of several
 * `SONG_ENDED` reports only the first one counts. The party room's invite and the companion
 * server's media URLs go only to screens that showed the host's pass (`logic/screenPass.ts`): the
 * party code alone opens neither the room nor the server's files (#2159).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWebRTC } from '../audio/webRTCContextCore';
import { isScreenPeer } from '../../../lib/webrtc/logic/screenPeer';
import { encodeTvScreenFrames, TvScreenFrameReader } from '../logic/tvScreen';
import { hasScreenPass } from '../logic/screenPass';
import type { TvControlMessage } from '../logic/syncChannels';
import { parseTvRemoteCommand } from '../logic/tvCommands';
import type { Song, SongMeta } from '../db';
import { useTvScreenMedia } from './useTvScreenMedia';

const READY_TYPES = new Set(['TV_READY', 'PONG']);

/** The message takes the song off the TV: `STOP_SONG`, or `NEXT` with nothing left to play. */
const endsTvSong = ({ type, payload }: TvControlMessage) =>
  type === 'STOP_SONG' ||
  (type === 'REMOTE_COMMAND' && parseTvRemoteCommand(payload)?.command === 'NEXT');

/** A `PLAY_SONG` payload with a song. */
type TvSongPayload = Record<string, unknown> & { songData: Song | SongMeta };

/** The host session's playback position (`usePlaybackReporting.ts`). */
const currentHostTime = () =>
  (window as Window & { __melodiq_current_time?: number }).__melodiq_current_time || 0;

export function useTvScreenClients(onMessage: (type: string, payload?: unknown) => void) {
  const { manager, screenPeers } = useWebRTC();
  // The ref is the truth (a reply to `TV_READY` goes out before the re-render); state re-renders
  const readyIdsRef = useRef<string[]>([]);
  const [readyIds, setReadyIdsState] = useState<string[]>([]);
  const setReadyIds = useCallback((next: string[]) => {
    readyIdsRef.current = next;
    setReadyIdsState(next);
  }, []);
  /** Ready screens whose last `TV_READY` showed the host's pass. */
  const invitedRef = useRef(new Set<string>());
  /** `PLAY_SONG` payload of the song on the TV, null when none plays; not yet made for a screen. */
  const songRef = useRef<TvSongPayload | null>(null);
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  // The manager's own list, not React state: a screen's `TV_READY` follows its `identify` at once
  const isScreen = useCallback(
    (peerId: string) =>
      !!manager?.getConnectedPeers().some((p) => p.peerId === peerId && isScreenPeer(p)),
    [manager],
  );
  useEffect(() => {
    // A screen that left the party is no longer a connected TV
    const kept = readyIdsRef.current.filter(isScreen);
    if (kept.length !== readyIdsRef.current.length) setReadyIds(kept);
  }, [screenPeers, isScreen, setReadyIds]);

  const screenIds = useMemo(() => screenPeers.map((p) => p.peerId), [screenPeers]);

  const nextIdRef = useRef(0);
  /** Puts `message` on the wire to the given screens, as it is. */
  const post = useCallback(
    (message: TvControlMessage, peerIds: readonly string[]) => {
      if (!manager || peerIds.length === 0) return;
      const frames = encodeTvScreenFrames(message, `tv-${++nextIdRef.current}`);
      for (const peerId of peerIds) {
        for (const frame of frames) manager.sendToPeer(peerId, frame);
      }
    },
    [manager],
  );
  const sendFrame = useCallback(
    (peerId: string, frame: unknown) => manager?.sendToPeer(peerId, frame),
    [manager],
  );
  const isInvited = useCallback((peerId: string) => invitedRef.current.has(peerId), []);
  const {
    catchUp,
    onAck,
    songFor,
    sendSongMedia: sendMediaTo,
  } = useTvScreenMedia({ send: post, sendFrame, screenIds, isInvited });

  /** Sends each screen the song with only the media URLs it may have. */
  const sendSong = useCallback(
    (payload: TvSongPayload, peerIds: readonly string[]) => {
      for (const peerId of peerIds) {
        const songData = songFor(peerId, payload.songData);
        post({ type: 'PLAY_SONG', payload: { ...payload, songData } }, [peerId]);
      }
    },
    [post, songFor],
  );
  /** Sends `message` to the given screens, by default to every ready one. */
  const send = useCallback(
    (message: TvControlMessage, peerIds: readonly string[] = readyIdsRef.current) => {
      if (message.type === 'PLAY_SONG') {
        const payload = message.payload as Partial<TvSongPayload> | undefined;
        songRef.current = payload?.songData ? (payload as TvSongPayload) : null;
        if (songRef.current) return sendSong(songRef.current, peerIds);
      } else if (endsTvSong(message)) {
        songRef.current = null;
      }
      post(message, peerIds);
    },
    [post, sendSong],
  );
  /** Sends the session to every ready screen, its `roomUrl` only to the invited ones. */
  const sendSessionInfo = useCallback(
    (info: { roomUrl: string | null }) => {
      for (const peerId of readyIdsRef.current) {
        const roomUrl = invitedRef.current.has(peerId) ? info.roomUrl : null;
        send({ type: 'HOST_SESSION_INFO', payload: { ...info, roomUrl } }, [peerId]);
      }
    },
    [send],
  );

  useEffect(() => {
    if (!manager) return;
    const readers = new Map<string, TvScreenFrameReader>();
    return manager.on('message', (peerId, raw) => {
      if (!isScreen(peerId)) return;
      let reader = readers.get(peerId);
      if (!reader) readers.set(peerId, (reader = new TvScreenFrameReader()));
      const message = reader.read(raw);
      if (!message) return;
      if (message.type === 'MEDIA_ACK') {
        onAck(peerId, message.payload);
        return;
      }
      if (message.type === 'SONG_ENDED') {
        if (!songRef.current) return; // another TV reported it first
        songRef.current = null;
      }
      const isReady = READY_TYPES.has(message.type);
      if (isReady) {
        if (hasScreenPass(message.payload)) invitedRef.current.add(peerId);
        else invitedRef.current.delete(peerId);
      }
      const joined = isReady && !readyIdsRef.current.includes(peerId);
      if (joined) setReadyIds([...readyIdsRef.current, peerId]);
      onMessageRef.current(message.type, message.payload);
      const song = songRef.current;
      if (isReady && !song) {
        send({ type: 'STOP_SONG' }, [peerId]);
      } else if (joined && song) {
        void catchUp(peerId, song.songId).then((delivered) => {
          if (!delivered || songRef.current !== song) return; // the song ended or changed
          sendSong({ ...song, currentTime: currentHostTime() }, [peerId]);
        });
      }
    });
  }, [manager, isScreen, send, sendSong, setReadyIds, catchUp, onAck]);

  /**
   * The song is no longer on a TV: a TV on this device reported its end (screens that report it
   * later do not count), or no TV is connected any more and the host plays it itself.
   */
  const forgetSong = useCallback(() => {
    songRef.current = null;
  }, []);

  /** Stops the song on every screen and stops treating them as connected TVs. */
  const disconnect = useCallback(() => {
    send({ type: 'STOP_SONG' });
    setReadyIds([]);
  }, [send, setReadyIds]);

  /** Sends a song's local files to every ready screen; false when a newer song took over. */
  const sendSongMedia = useCallback(
    (song: Song | SongMeta) => sendMediaTo(song, () => readyIdsRef.current),
    [sendMediaTo],
  );

  return {
    isConnected: readyIds.length > 0,
    send,
    sendSessionInfo,
    disconnect,
    forgetSong,
    sendSongMedia,
  };
}
