import type { Song } from '../../../core/types';
import { isSafeRelativeName } from '../safeName';

/**
 * What a sharing server tells about a song in its manifest, so that another host can list and
 * play it without copying it (ADR-0015 decision 4: streaming is reading). Files are named like
 * in the item's file list, relative to its folder; no path of the sharing server leaves it.
 */
export const MEDIA_KEYS = [
  'audio',
  'video',
  'originalAudio',
  'instrumentalAudio',
  'vocalsAudio',
  'cover',
  'background',
] as const;
type MediaKey = (typeof MEDIA_KEYS)[number];

const TEXT_KEYS = ['edition', 'album', 'genre', 'language', 'year'] as const;

export interface ShareSongMeta {
  edition?: string;
  album?: string;
  genre?: string;
  language?: string;
  year?: string;
  bpm: number;
  gap: number;
  duration: number;
  hasSeparation: boolean;
  hasNotes: boolean;
  /** The karaoke `.txt`. */
  txt: string;
  /** A video that is a web page (YouTube), not a file. */
  videoUrl?: string;
  media: Partial<Record<MediaKey, string>>;
}

const NOTE_LINE = /^[:*FRG]\s/m;
const WEB_URL = /^https?:\/\//i;

/**
 * The meta of a karaoke song; `files` are the files the share offers for it. Undefined for a song
 * without a `.txt` among them (sheet music only): it cannot be sung from another host.
 */
export function songMetaOf(
  song: Song,
  files: { name: string; path: string }[],
): ShareSongMeta | undefined {
  const nameOf = (file: string | null): string | undefined =>
    file ? files.find((f) => f.path === file)?.name : undefined;
  const txt = nameOf(song.txtPath || null);
  if (!txt || !song.karaoke) return undefined;
  const media: ShareSongMeta['media'] = {};
  for (const key of MEDIA_KEYS) {
    const name = nameOf(song[key]);
    if (name) media[key] = name;
  }
  return {
    ...Object.fromEntries(TEXT_KEYS.flatMap((k) => (song[k] ? [[k, song[k]]] : []))),
    bpm: song.bpm || 0,
    gap: song.gap || 0,
    duration: song.duration || 0,
    hasSeparation: song.hasSeparation,
    hasNotes: NOTE_LINE.test(song.txtContent),
    txt,
    ...(song.video && WEB_URL.test(song.video) ? { videoUrl: song.video.slice(0, 500) } : {}),
    media,
  };
}

const number = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Reads the meta another server sent; undefined when it has none or no usable `.txt`. */
export function parseSongMeta(raw: unknown): ShareSongMeta | undefined {
  const m = raw as Record<string, unknown> | null | undefined;
  if (!m || typeof m !== 'object' || !isSafeRelativeName(m.txt)) return undefined;
  const sent = (m.media ?? {}) as Record<string, unknown>;
  const media: ShareSongMeta['media'] = {};
  for (const key of MEDIA_KEYS) {
    const name = sent[key];
    if (isSafeRelativeName(name)) media[key] = name;
  }
  const texts = TEXT_KEYS.flatMap((k) => {
    const value = m[k];
    return typeof value === 'string' && value ? [[k, value.slice(0, 200)]] : [];
  });
  const video = typeof m.videoUrl === 'string' && WEB_URL.test(m.videoUrl) ? m.videoUrl : '';
  return {
    ...Object.fromEntries(texts),
    bpm: number(m.bpm),
    gap: number(m.gap),
    duration: number(m.duration),
    hasSeparation: m.hasSeparation === true,
    hasNotes: m.hasNotes === true,
    txt: m.txt,
    ...(video ? { videoUrl: video.slice(0, 500) } : {}),
    media,
  };
}
