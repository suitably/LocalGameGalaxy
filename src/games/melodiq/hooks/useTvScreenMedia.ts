/**
 * Local song files to network screens [ID: HOOK-MELODIQ-TV-SCREEN-MEDIA]
 *
 * A song from a local folder has file handles or Blobs a network screen cannot open. Each screen
 * gets the files from its own `TvMediaSender` (`logic/tvMediaTransfer.ts`) as base64 frames on
 * its data channel (`logic/tvScreen.ts`) and shows "waiting for download" meanwhile. The screen
 * confirms every `TV_ACK_EVERY` chunks, so at most one window (~1 MB) waits in the channel's
 * buffer. Videos above `TV_SCREEN_MAX_VIDEO_BYTES` stay on the host.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { Song, SongMeta } from '../db';
import { TvMediaSender, type TvMediaMessage } from '../logic/tvMediaTransfer';
import {
  encodeTvScreenMediaFrame,
  TV_SCREEN_MAX_VIDEO_BYTES,
  TV_SCREEN_MEDIA_CHUNK_BYTES,
  type TvScreenMediaFrame,
} from '../logic/tvScreen';
import type { TvControlMessage } from '../logic/syncChannels';

type MediaSong = Song | SongMeta;

interface TvScreenMediaDeps {
  /** Sends a TV control message to the given screens. */
  send: (message: TvControlMessage, peerIds: readonly string[]) => void;
  /** Sends one wire frame to a screen. */
  sendFrame: (peerId: string, frame: TvScreenMediaFrame) => void;
  /** Screens still in the party. */
  screenIds: readonly string[];
}

export function useTvScreenMedia({ send, sendFrame, screenIds }: TvScreenMediaDeps) {
  const sendersRef = useRef(new Map<string, TvMediaSender>());
  /** The last song whose files went out, for screens that join while it plays. */
  const songRef = useRef<MediaSong | null>(null);
  const generationRef = useRef(0);

  // A screen that left gets nothing more; when it comes back it starts without files
  useEffect(() => {
    for (const [peerId, sender] of sendersRef.current) {
      if (screenIds.includes(peerId)) continue;
      sender.reset();
      sendersRef.current.delete(peerId);
    }
  }, [screenIds]);

  const senderFor = useCallback((peerId: string) => {
    let sender = sendersRef.current.get(peerId);
    if (!sender) {
      sender = new TvMediaSender({
        chunkBytes: TV_SCREEN_MEDIA_CHUNK_BYTES,
        maxVideoBytes: TV_SCREEN_MAX_VIDEO_BYTES,
      });
      sendersRef.current.set(peerId, sender);
    }
    return sender;
  }, []);

  /** Resolves false when a newer song took over on one of the screens (or it left). */
  const transfer = useCallback(
    async (song: MediaSong, peerIds: readonly string[]) => {
      const waiting = peerIds.filter((peerId) => senderFor(peerId).needsTransfer(song));
      if (waiting.length === 0) return true;
      const value = { title: song.title, artist: song.artist };
      send({ type: 'REMOTE_COMMAND', payload: { command: 'WAIT_FOR_DOWNLOAD', value } }, waiting);
      const post = (peerId: string) => (message: TvMediaMessage) => {
        if (typeof message === 'string') send(JSON.parse(message) as TvControlMessage, [peerId]);
        else sendFrame(peerId, encodeTvScreenMediaFrame(message));
      };
      // A failed screen is logged and plays what it has (`TvMediaSender.send`)
      const results = await Promise.all(
        waiting.map((peerId) => senderFor(peerId).send(song, post(peerId))),
      );
      return results.every(Boolean);
    },
    [send, sendFrame, senderFor],
  );

  /**
   * Sends the song's local files to the ready screens, also to those that get ready meanwhile
   * (each is tried once). Resolves false when a newer song was sent meanwhile; a screen that
   * leaves or fails does not hold the song for the others.
   */
  const sendSongMedia = useCallback(
    async (song: MediaSong, readyIds: () => readonly string[]) => {
      const generation = ++generationRef.current;
      const isCurrent = () => generationRef.current === generation;
      songRef.current = song;
      const tried = new Set<string>();
      for (;;) {
        const next = readyIds().filter((peerId) => !tried.has(peerId));
        if (!isCurrent() || next.length === 0) break;
        next.forEach((peerId) => tried.add(peerId));
        await transfer(song, next);
      }
      return isCurrent();
    },
    [transfer],
  );

  /**
   * Gives a screen that joined the files of the song on the TV (if they went out before).
   * Resolves false when the screen should not get that song: a newer one is on its way
   * (`sendSongMedia` serves the screen) or took over during the transfer.
   */
  const catchUp = useCallback(
    async (peerId: string, songId: unknown) => {
      const song = songRef.current;
      if (!song || song.id !== songId) return false;
      return transfer(song, [peerId]);
    },
    [transfer],
  );

  /** A screen confirmed `received` chunks. */
  const onAck = useCallback((peerId: string, payload: unknown) => {
    const received = Number((payload as { received?: unknown } | undefined)?.received);
    sendersRef.current.get(peerId)?.onAck(received);
  }, []);

  return { sendSongMedia, catchUp, onAck };
}
