/**
 * Melodiq songs on the companion server, as Melodiq Notes reads them [ID: LIB-COMPANION-SCORES]
 *
 * A song folder is the only store for Melodiq and Melodiq Notes (#568): the karaoke `.txt` with
 * its mix, sheet music with bar marks, and extra recordings. Songs without `.txt` (sheet music
 * only) are listed with `?all=1`. Writing goes through `notesLibraryApi.ts`.
 */
import { getHelperUrl, isHelperActive } from './companionSettings';
import { companionRequest as request, companionUrl } from './companionHttp';
import { CompanionRequestError, fetchWhole } from './companionRequest';
import { allSongPages } from './songPages';

export { companionUrl };

export interface SongScore {
  file: string;
  /** Server-relative media URL with token; resolve with companionUrl(). */
  url: string;
  hasMarks: boolean;
  /** Free text shown instead of the file name (`song.json`), or null. */
  label?: string | null;
  /** Hidden and renamed parts (`song.json`, #564); absent on older servers. */
  parts?: ScorePartSettings;
}

/** How one part of a score shows on the Notes stage (#564); defaults are left out. */
export interface PartSetting {
  /** Left out of seats, the pult part list and the part count. */
  hidden?: true;
  /** A hidden part the synth plays as backing (default: muted). */
  playback?: 'synth';
  /** Display name instead of the part name in the score. */
  name?: string;
  /** Strum direction overrides of a guitar part (#634); absent = derived from rhythm and marks. */
  strum?: StrumSetting;
}

/** One stroke direction for a whole song or bar, or `auto` (score marks, then rhythm). */
export type StrumMode = 'auto' | 'down' | 'up';

/** Strum overrides of one part (#634): song-wide direction and per-bar directions. */
export interface StrumSetting {
  /** Every strum of the part goes this way, unless its bar says otherwise. */
  mode?: 'down' | 'up';
  /** By played bar number (1-based, as the stage labels bars); wins over `mode`. */
  bars?: Record<string, StrumMode>;
}

/** Part settings of one score, by part id. */
export type ScorePartSettings = Record<string, PartSetting>;

interface SongRecording {
  file: string;
  /** Server-relative media URL with token. */
  url: string;
}

export interface CompanionSong {
  id: string;
  title: string;
  artist: string;
  /** Mixed recording (server-relative media URL). */
  originalAudio: string | null;
  audio: string | null;
  instrumentalAudio: string | null;
  cover: string | null;
  /** The UltraStar `.txt` (karaoke lyrics and notes); Melodiq Notes shows it as a vocal part (#566).
   * Song lists leave it out (#1446): `withTxt` fetches it. */
  txtContent?: string;
  /** In song lists without `txtContent`: whether the `.txt` has notes; absent on older servers. */
  hasNotes?: boolean;
  /** False for a song without karaoke `.txt` (sheet music only); absent on older servers. */
  karaoke?: boolean;
  /** Header fields of the karaoke `.txt`; absent for songs without one. */
  genre?: string;
  language?: string;
  /** UltraStar `#ALBUM`, else `song.json` `album`; absent when unknown. */
  album?: string;
  year?: string;
  /** Sheet music in the song folder. */
  scores?: SongScore[];
  /** Audio in the song folder besides the mix (Notes recordings). */
  recordings?: SongRecording[];
}

export interface StoredBarMarks {
  marks: { beat: number; sec: number }[];
  offsetSec: number;
  /** Recording the marks belong to: a file in the song folder, or null for the song's mix. */
  audio: string | null;
  /** `ALIGN_VERSION` of the alignment that made the marks; missing in marks stored before it was kept. */
  aligner?: number | null;
  /** How the recording plays: bar by bar, one steady tempo through the marks, or the score's tempo. */
  mode?: 'bars' | 'steady' | 'off';
  /** Corrected by hand (pinned bars, offset); never replaced by a newer alignment. */
  edited?: boolean;
}

export const isCompanionEnabled = () => isHelperActive() && !!getHelperUrl();

/** Every song folder, also those without `.txt`: the Melodiq Notes library. No `txtContent`. */
export const listLibrarySongs = () =>
  allSongPages('/api/songs?all=1&txt=0', request) as Promise<CompanionSong[]>;

export const getCompanionSong = (id: string) =>
  request<CompanionSong>(`/api/songs/${encodeURIComponent(id)}`);

/** A note line of an UltraStar `.txt` (`:`, `*`, `F`, `R` or `G`, then a space). */
const NOTE_LINE = /^[:*FRG]\s/m;

/** Whether the song's `.txt` has note lines; from a list (`hasNotes`) or the `.txt` itself. */
export const txtHasNoteLines = (song: CompanionSong) =>
  song.txtContent === undefined && song.hasNotes !== undefined
    ? song.hasNotes
    : NOTE_LINE.test(song.txtContent ?? '');

/** The song with its `.txt`: a song from a list whose `.txt` has notes is fetched again. */
export const withTxt = async (song: CompanionSong): Promise<CompanionSong> =>
  song.txtContent === undefined && song.hasNotes ? getCompanionSong(song.id) : song;

/**
 * Whether the song has karaoke notes Melodiq Notes can play as a vocal part. A `.txt` with headers
 * only (the stub a download writes when USDB has no lyrics) has nothing to sing.
 */
export const hasKaraoke = (song: CompanionSong) => song.karaoke !== false && txtHasNoteLines(song);

/** The song's mixed recording (server-relative media URL), if it has one. */
export const songRecording = (song: CompanionSong) => song.originalAudio ?? song.audio;

/**
 * The answer with a file at a full address: a file on the server (`companionUrl`) or, as an object URL, one of
 * this device. `/media` answers 403 for a file that is gone as well as for one outside the
 * library, and a wrong key with 401; the paths come from the server's own list, so 403 means gone.
 */
async function fileAnswer(url: string, signal?: AbortSignal): Promise<Response> {
  const res = await fetchWhole(url, { signal });
  if (!res.ok) {
    const status = res.status === 403 ? 404 : res.status;
    throw new CompanionRequestError(status, undefined, `HTTP ${res.status}`);
  }
  return res;
}

/** The bytes at a full address. */
export const fetchFileAt = async (url: string): Promise<ArrayBuffer> =>
  (await fileAnswer(url)).arrayBuffer();

/** The file at a full address, for saving it: a large one need not be in memory. */
export const fetchBlobAt = async (url: string, signal?: AbortSignal): Promise<Blob> =>
  (await fileAnswer(url, signal)).blob();

/** A song's file by its server path; `fetchFileAt` says how it fails. */
export const fetchCompanionFile = (path: string) => fetchFileAt(companionUrl(path));

/** Opens musescore.com's search for the song; the user downloads the MusicXML with their own account. */
export const scoreSearchUrl = (artist: string, title: string) =>
  `https://musescore.com/sheetmusic?text=${encodeURIComponent(`${artist} ${title}`.trim())}`;

/** Opens Songsterr's search for the song; the user downloads the Guitar Pro (.gp) tab there. */
export const songsterrSearchUrl = (artist: string, title: string) =>
  `https://www.songsterr.com/?pattern=${encodeURIComponent(`${artist} ${title}`.trim())}`;
