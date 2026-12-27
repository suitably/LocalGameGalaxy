import { type SongMeta } from '../db';
import { type LocalSong } from './localLibraryProvider';

/** Whether the song's files are on the host's device, so no server can work on it. */
export const isOnThisDevice = ({ source }: { source?: string }): boolean =>
  source === 'local' || source === 'device';

/** List entry of a song whose files are on this device (local folder, Android app), incl. its album (#636). */
export function toLocalSongMeta(s: LocalSong): SongMeta {
  return {
    id: s.id,
    source: s.source,
    title: s.title,
    artist: s.artist,
    bpm: s.bpm,
    year: s.year,
    language: s.language,
    genre: s.genre,
    cover: s.cover,
    coverThumbnail: s.coverThumbnail,
    video: s.video,
    audio: s.audio,
    originalAudio: s.originalAudio,
    instrumentalAudio: s.instrumentalAudio,
    vocalsAudio: s.vocalsAudio,
    hasSeparation: s.hasSeparation,
    duration: s.duration,
    edition: s.edition,
    album: s.album,
    hasCover: s.hasCover,
    hasVideo: s.hasVideo,
    txtPath: s.dirPath,
  };
}

/** Songs on this device first, then server songs whose id is not taken yet. */
export function mergeLibraries(local: SongMeta[], server: SongMeta[]): SongMeta[] {
  if (server.length === 0) return local;
  if (local.length === 0) return server;
  const seen = new Set<string>();
  return [...local, ...server].filter((s) => !seen.has(s.id) && Boolean(seen.add(s.id)));
}
