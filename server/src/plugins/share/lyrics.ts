import crypto from 'node:crypto';
import { AI_SYNC_HEADER, aiSyncedOn } from '../melodiq/services/aiSync';
import { hasNotes, headerValue, setHeaders } from '../melodiq/services/ultrastarTxt';

/**
 * The lyrics of a song as something of their own: notes, syllables and their timing, without the
 * headers that name files. Two hosts compare them, and one takes the other's (ADR-0015
 * decision 4). Pure: no file or network access.
 */

/** What a host tells about the lyrics of a song it shares. */
export interface ShareLyrics {
  /** Equal for two `.txt` files that are sung the same. */
  key: string;
  /** When the `.txt` was last written, ms since 1970. */
  changedAt: number;
  /** The host that AI-synced them, when known. */
  aiSync?: string;
}

/** Headers that belong to the notes; every other header stays with the host it is on. */
const LYRICS_HEADERS = [
  'BPM',
  'GAP',
  'RELATIVE',
  'MEDLEYSTARTBEAT',
  'MEDLEYENDBEAT',
  'P1',
  'P2',
  'DUETSINGERP1',
  'DUETSINGERP2',
];

/**
 * A name of a third singer makes `P 3` lines theirs instead of both singers' (#2686). They count in
 * the key only when set, so that every other song keeps the key an older host makes of it.
 */
const THIRD_SINGER_HEADERS = ['P3', 'DUETSINGERP3'];

const linesOf = (txt: string): string[] =>
  txt
    .replace(/^\uFEFF/, '')
    .split('\n')
    .map((line) => line.replace(/\r$/, ''));

const isHeader = (line: string): boolean => line.startsWith('#');

export function lyricsKey(txt: string): string {
  const lines = linesOf(txt);
  const plain = lines.join('\n');
  const values = LYRICS_HEADERS.map((name) => headerValue(plain, name).replace(',', '.'));
  for (const name of THIRD_SINGER_HEADERS) {
    const value = headerValue(plain, name);
    if (value) values.push(`${name}:${value}`);
  }
  const body = lines.filter((l) => !isHeader(l) && l.trim()).map((l) => l.trimEnd());
  return crypto
    .createHash('sha256')
    .update([...values, ...body].join('\n'))
    .digest('hex');
}

/** Undefined for a text without notes: there are no lyrics to take from it. */
export function lyricsOf(txt: string, changedAt: number): ShareLyrics | undefined {
  if (!hasNotes(txt)) return undefined;
  const aiSync = aiSyncedOn(txt);
  return { key: lyricsKey(txt), changedAt, ...(aiSync ? { aiSync } : {}) };
}

/** Reads what another server sent; undefined when it is not usable. */
export function parseLyrics(raw: unknown): ShareLyrics | undefined {
  const l = raw as Record<string, unknown> | null | undefined;
  if (!l || typeof l.key !== 'string' || !/^[0-9a-f]{64}$/.test(l.key)) return undefined;
  const changedAt = typeof l.changedAt === 'number' && l.changedAt > 0 ? l.changedAt : 0;
  const aiSync = typeof l.aiSync === 'string' ? l.aiSync.slice(0, 60) : '';
  return { key: l.key, changedAt, ...(aiSync ? { aiSync } : {}) };
}

/**
 * `ours` with their lyrics: their notes and the headers that belong to them, our other headers
 * (stems, video, pictures, title and artist, so that the song keeps its id). Nothing of theirs
 * that names a file is taken over. Line ends stay as ours are.
 */
export function takeLyrics(theirs: string, ours: string): string {
  const source = linesOf(theirs).join('\n');
  const merged = [
    ...linesOf(ours).filter(isHeader),
    ...linesOf(theirs).filter((l) => !isHeader(l)),
  ].join('\n');
  const headers = Object.fromEntries(
    [...LYRICS_HEADERS, ...THIRD_SINGER_HEADERS, AI_SYNC_HEADER].map((name) => [
      name,
      headerValue(source, name) || null,
    ]),
  );
  const result = setHeaders(merged, headers);
  return ours.includes('\r\n') ? result.replace(/\n/g, '\r\n') : result;
}
