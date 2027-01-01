import path from 'node:path';
import type { Song } from '../../core/types';
import type { ShareItem } from './kinds';
import type { ShareFileWithHash } from './manifest';
import { recordingOf } from './pullMerge';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { isStemFile, namedAudio } from '../../plugins/melodiq/services/songAudio';
import { headerValue, setHeaders } from '../../plugins/melodiq/services/ultrastarTxt';

/**
 * Which songs without separated tracks here the other host has in separated form, and what their
 * version of one consists of (ADR-0015 decision 4). Pure: no file or network access.
 */

export interface StemCandidate {
  item: ShareItem;
  song: Song;
}

/**
 * The songs both libraries have by id, where only the other one has stems. Only the exact id
 * counts (`songIds.ts`): former ids can be shared by different songs.
 */
export function stemCandidates(songs: readonly Song[], manifest: ShareItem[]): StemCandidate[] {
  const byId = new Map(songs.map((s) => [s.id, s]));
  const result: StemCandidate[] = [];
  for (const item of manifest) {
    const song = item.kind === 'song' && item.stems ? byId.get(item.id) : undefined;
    if (song?.karaoke && song.txtPath && !song.hasSeparation) result.push({ item, song });
  }
  return result;
}

const isTxt = (file: ShareFileWithHash): boolean => /^[^/]+\.txt$/i.test(file.name);

/** Their `.txt` of the song: the one named like ours, else the only one. */
export function theirTxtFile(
  files: ShareFileWithHash[],
  ownTxtName: string,
): ShareFileWithHash | null {
  const txts = files.filter(isTxt);
  const own = ownTxtName.toLowerCase();
  return txts.find((f) => f.name.toLowerCase() === own) ?? (txts.length === 1 ? txts[0] : null);
}

export interface TheirVersion {
  recording: ShareFileWithHash;
  vocals: ShareFileWithHash;
  instrumental: ShareFileWithHash;
}

/**
 * The recording their `.txt` (`txt`) plays and the stems of it; null when one of the three is not
 * among the item's files. Stems without a header are found by name, as the scanner does, but only
 * in a folder of one song: else nobody knows whose they are.
 */
export function theirVersion(files: ShareFileWithHash[], txt: string): TheirVersion | null {
  const named = (name: string) => files.find((f) => f.name === name);
  const single = files.filter(isTxt).length === 1;
  const stem = (header: 'VOCALS' | 'INSTRUMENTAL'): ShareFileWithHash | undefined => {
    const value = headerValue(txt, header);
    if (value) return named(value);
    // an empty header says that the song has no stems
    const empty = txt.split('\n').some((line) => line.trim().toUpperCase() === `#${header}:`);
    if (empty || !single) return undefined;
    const word = header.toLowerCase();
    return files.find((f) => {
      const name = f.name.toLowerCase();
      return isStemFile(f.name) && name.includes(word) && !name.includes(`no_${word}`);
    });
  };
  const vocals = stem('VOCALS');
  const instrumental = stem('INSTRUMENTAL');
  const recordingName = recordingOf(txt);
  const recording = named(recordingName);
  // a `.txt` that names only the instrumental says nothing about the full recording
  if (!recording || !vocals || !instrumental || isStemFile(recordingName)) return null;
  return { recording, vocals, instrumental };
}

/** `name`, else `name (2)`, `name (3)` …: the first one `taken` does not have. */
export function freeName(name: string, taken: (candidate: string) => boolean): string {
  const { dir, name: base, ext } = path.posix.parse(name);
  let candidate = name;
  for (let n = 2; taken(candidate); n++) {
    candidate = path.posix.join(dir, `${base} (${n})${ext}`);
  }
  return candidate;
}

/** File names, as they are on this host, of the recording and stems a `.txt` is to name. */
export interface LocalNames {
  recording: string;
  vocals: string;
  instrumental: string;
}

/**
 * Headers that add stems to our `.txt`. `instrumentalMix` says that their song plays the
 * instrumental by default, as after a separation on a host.
 */
export function addStemHeaders(
  names: LocalNames,
  instrumentalMix: boolean,
): Record<string, string | null> {
  const headers: Record<string, string | null> = {
    VOCALS: names.vocals,
    INSTRUMENTAL: names.instrumental,
  };
  if (instrumentalMix) {
    Object.assign(headers, {
      MP3: names.instrumental,
      AUDIO: null,
      ORIGINAL: names.recording,
      ORIGINALAUDIO: null,
    });
  }
  return headers;
}

/** Whether their `.txt` plays the instrumental by default. */
export const playsInstrumental = (txt: string): boolean => {
  const mix = namedAudio(txt);
  return mix !== '' && mix === headerValue(txt, 'INSTRUMENTAL');
};

/** Headers about media this host keeps when it takes their `.txt`. */
const KEPT_HEADERS = ['VIDEO', 'VIDEOGAP', 'COVER', 'BACKGROUND'];

/**
 * Their `.txt` for this host: their notes and timing, which belong to their recording, under our
 * title and artist (the song keeps its id) and with our video and pictures.
 */
export function takenTxt(
  theirs: string,
  ours: string,
  song: Pick<Song, 'title' | 'artist'>,
  names: LocalNames,
): string {
  const instrumentalMix = playsInstrumental(theirs);
  const kept = Object.fromEntries(KEPT_HEADERS.map((h) => [h, headerValue(ours, h) || null]));
  return setHeaders(theirs.replace(/^\uFEFF/, ''), {
    TITLE: song.title,
    ARTIST: song.artist,
    ...kept,
    MP3: names.recording,
    AUDIO: null,
    ORIGINAL: null,
    ORIGINALAUDIO: null,
    ...addStemHeaders(names, instrumentalMix),
  });
}
