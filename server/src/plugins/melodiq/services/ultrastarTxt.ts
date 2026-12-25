/**
 * Pure UltraStar .txt helpers used by the download pipeline [ID: SERVER-MELODIQ-ULTRASTAR-TXT]
 */

/** True if the text contains at least one note line (`:`, `*`, `F`, `R`, `G` followed by whitespace). */
export function hasNotes(txt?: string | null): boolean {
  return Boolean(txt && txt.split('\n').some((l) => /^[:*FRG]\s/.test(l.trim())));
}

/** Search term without bracketed suffixes like "(Live)" or "[Remastered]" and with collapsed spaces. */
export function cleanSearchTerm(value: string): string {
  return value
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface MediaHeaders {
  /** Value for `#MP3`. */
  mp3: string;
  /** Value for `#VIDEO` (file name or stream URL); omitted when empty. */
  video?: string;
  /** Value for `#COVER`; omitted when undefined. */
  cover?: string;
}

/** True if the text has the headers needed to keep it (otherwise a minimal .txt is written). */
export function hasSongHeaders(txt?: string | null): txt is string {
  return Boolean(txt && (txt.includes('#TITLE') || txt.includes('#ARTIST')));
}

/** Name of a header line in upper case, or null for every other line. */
const headerName = (line: string): string | null =>
  /^#([^:]+):/.exec(line)?.[1].trim().toUpperCase() ?? null;

/**
 * Sets the named headers and leaves every other line as it is. New values are inserted after the
 * last header line, in the given order; null removes the header.
 */
export function setHeaders(txt: string, headers: Record<string, string | null>): string {
  const lines = txt.split('\n').filter((l) => !Object.hasOwn(headers, headerName(l) ?? ''));
  const lastHeaderIdx = lines.reduce((acc, l, i) => (l.startsWith('#') ? i : acc), 0);
  const inserted = Object.entries(headers)
    .filter(([, value]) => value !== null)
    .map(([name, value]) => `#${name}:${value}`);
  lines.splice(lastHeaderIdx + 1, 0, ...inserted);
  return lines.join('\n');
}

/**
 * Replaces `#MP3`, `#VIDEO`, `#COVER` and `#BACKGROUND` of a fetched text, which name files of its
 * author, with the downloaded media. `#VIDEOGAP` goes too: it is about the author's video, and a
 * download takes audio and video from the same page (#1505).
 */
export function rewriteMediaHeaders(txt: string, media: MediaHeaders): string {
  return setHeaders(txt, {
    BACKGROUND: null,
    VIDEOGAP: null,
    MP3: media.mp3,
    VIDEO: media.video || null,
    COVER: media.cover ?? null,
  });
}

/** The value of a header ('' when there is none; the last one counts), without quotes around it. */
export function headerValue(txt: string | null | undefined, name: string): string {
  const line = (txt ?? '')
    .split('\n')
    .filter((l) => headerName(l) === name)
    .at(-1);
  const value = line ? line.slice(line.indexOf(':') + 1).trim() : '';
  return value.replace(/^["']|["']$/g, '');
}

/** The `#VIDEO` value of a .txt ('' when there is none), so a re-download can keep it. */
export const videoHeader = (txt?: string | null): string => headerValue(txt, 'VIDEO');

/**
 * `current` with the notes and `#GAP` that the aligner made (`aligned`) from the text `before`, or
 * null when notes, `#BPM` or `#GAP` changed since `before`: the result then does not fit any more.
 */
export function withAlignedNotes(before: string, current: string, aligned: string): string | null {
  if (current === before) return aligned;
  const isHeader = (l: string) => l.startsWith('#');
  const linesOf = (txt: string) => txt.replace(/^\uFEFF/, '').split('\n');
  const sung = (txt: string) =>
    [
      headerValue(txt, 'BPM'),
      headerValue(txt, 'GAP'),
      ...linesOf(txt)
        .filter((l) => !isHeader(l) && l.trim())
        .map((l) => l.replace(/\r$/, '')),
    ].join('\n');
  if (sung(before) !== sung(current)) return null;
  const merged = [
    ...linesOf(current).filter(isHeader),
    ...linesOf(aligned).filter((l) => !isHeader(l)),
  ].join('\n');
  return setHeaders(merged, { GAP: headerValue(aligned, 'GAP') || '0' });
}

/** Minimal playable .txt (no notes) when no lyrics file could be obtained. */
export function buildMinimalTxt(song: { title: string; artist: string } & MediaHeaders): string {
  return [
    `#TITLE:${song.title}`,
    `#ARTIST:${song.artist}`,
    `#MP3:${song.mp3}`,
    song.video ? `#VIDEO:${song.video}` : null,
    song.cover !== undefined ? `#COVER:${song.cover}` : null,
    `#BPM:200`,
    `#GAP:0`,
    `E`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** YouTube video id in a URL, a USDB `v=`/`a=` value or a bare 11-character id. */
export function extractYouTubeId(str?: string | null): string | null {
  if (!str || typeof str !== 'string') return null;
  let decoded = str;
  try {
    if (str.includes('%')) decoded = decodeURIComponent(str);
  } catch {
    // ignore decode error
  }

  const urlMatch = decoded.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:[^/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
  );
  if (urlMatch) return urlMatch[1];

  const usdbMatch = decoded.match(/(?:^|[,\s])(?:v|a)=([a-zA-Z0-9_-]{11})(?:[,\s]|$)/);
  if (usdbMatch) return usdbMatch[1];

  const trimmed = decoded.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}
