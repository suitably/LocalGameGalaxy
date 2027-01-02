import type { RoomListenerInfo } from './roomListener';
import type { Hono } from 'hono';
import type { PairingStore } from './pairing';
import type { ShareStore } from '../plugins/share/store';
import type { GrantStore } from '../plugins/share/grants';
import type { PullManager } from '../plugins/share/pullManager';
import type { RemoteLibrary } from '../plugins/share/remote/library';
import type { ProcessService } from '../plugins/share/process/service';
import type { AutoSeparation } from '../plugins/share/auto/service';
import type { ProcessRunner } from '../plugins/share/process/runner';

export interface ApiKey {
  id: string;
  name: string;
  token: string;
  allowManagement: boolean;
  allowSongDeletion: boolean;
  /** Tabletop: store named table states (save games) on the server. Missing in older configs. */
  allowTabletopSaves?: boolean;
  /** Tabletop: replace a game's default template (what a new table starts from). */
  allowTabletopTemplates?: boolean;
  /** Tabletop: delete saved games. Missing in older configs; loading copies `allowSongDeletion`. */
  allowTabletopGameDeletion?: boolean;
  /** Replace a song's lyrics or video. Missing in older configs; loading copies `allowSongDeletion`. */
  allowSongEditing?: boolean;
  createdAt: string;
}

/** Capability flags of an API key; the master token and management keys hold all of them. */
export type ApiKeyPermission =
  | 'allowManagement'
  | 'allowSongDeletion'
  | 'allowTabletopSaves'
  | 'allowTabletopTemplates'
  | 'allowTabletopGameDeletion'
  | 'allowSongEditing';

export type HonoEnv = {
  Variables: {
    isMasterToken: boolean;
    apiKey?: ApiKey;
    /** The songs of the owner's other devices; set for the song routes where sharing is on. */
    remoteSongs?: RemoteSongSource;
  };
};

/** Songs that are on another of the owner's devices and are played through this server. */
export interface RemoteSongSource {
  /** Those this server does not have itself, without their `.txt`. */
  list: (local: Song[], token: string, search: string) => ClientSong[];
  /** One of them with its `.txt`; null when no reachable device has it. */
  get: (songId: string, local: Song[], token: string) => Promise<ClientSong | null>;
}

/** Wiring of one app instance; the persisted settings live in `serverConfig` (`src/config.ts`). */
export interface ServerConfig {
  allowedOrigins?: string[];
  activePlugins: string[];
  /** Pairing code store; defaults to the process-wide one (tests inject their own). */
  pairingStore?: PairingStore;
  /** Library share store; defaults to the process-wide one (tests inject their own). */
  shareStore?: ShareStore;
  /** Grants for remembered devices; defaults to the file in the state folder. */
  grantStore?: GrantStore;
  /** The pulling side; defaults to the process-wide one. */
  pullManager?: PullManager;
  /** Songs of remembered devices; defaults to the process-wide one. */
  remoteLibrary?: RemoteLibrary;
  /** Separation for remembered devices; defaults to the process-wide one. */
  processService?: ProcessService;
  /** Separation asked of another server; defaults to the process-wide one. */
  processRunner?: ProcessRunner;
  /** Port and fingerprint of the host link, while it is open. */
  hostLinkInfo?: () => import('./hostLink/listener').HostLinkInfo | null;
  autoSeparation?: AutoSeparation;
  /** Hosts on this network; defaults to the process-wide one. */
  hostDiscovery?: import('./discovery/discovery').HostDiscovery;
  /** Room listener state (ADR-0014 path A); absent when no helper runs. */
  roomListenerInfo?: () => RoomListenerInfo | null;
}

export interface ServerConfigData {
  directories: string[];
  tabletopDirectories: string[];
  /** Melodiq Notes library (scores, recordings, bar marks); null = default data folder. */
  notesDir: string | null;
  port: number;
  token: string | null;
  downloadDir: string | null;
  usdbUsername: string | null;
  usdbPassword: string | null;
  apiKeys: ApiKey[];
  defaultDownloadMode: 'stream' | 'mp4' | 'none';
  autoVocalSeparation: boolean;
  githubOwner: string;
  githubRepo: string;
  githubToken: string | null;
}

export interface TabletopGameEntry {
  id: string; // crypto hash von jsonPath
  name: string;
  author?: string;
  description?: string;
  widgetCount: number;
  cardCount: number;
  format: 'flat-json' | 'pcio-folder' | 'tts-workshop' | 'unknown';
  jsonPath: string; // absolute path to the JSON file
  assetsDir: string | null; // absolute path to the assets/ folder, or null
  updatedAt: number;
  /** Third-party content (TTS save or `companionPrivate` copy): private to this server (D4). */
  private?: boolean;
}

export type ClientTabletopGameEntry = Omit<TabletopGameEntry, 'jsonPath' | 'assetsDir'> & {
  /** Saved via the API, so it can be overwritten and deleted. */
  saved: boolean;
};

export interface TabletopRawResponse {
  id: string;
  rawJson: string;
  assetMap: Record<string, string>;
  /** rawJson is the stored default template, not the game file (see PUT .../template). */
  template?: boolean;
}

export interface GalaxyPlugin {
  id: string;
  name: string;
  version: string;
  description?: string;
  init: (app: Hono<HonoEnv>, config: ServerConfig) => Promise<void> | void;
  /** Called when the server stops; synchronous, the process exits right after it. */
  destroy?: () => void;
}

export interface RoomPeer {
  id: string;
  name: string;
  joinedAt: number;
}

export interface Song {
  id: string;
  /** The id this song had before #1290 (several songs can share one); see `services/songIds.ts`. */
  legacyId?: string;
  /** The id it had while a `.txt` in Windows-1252 was read as UTF-8 (#2604). */
  garbledId?: string;
  title: string;
  artist: string;
  bpm: number;
  gap: number;
  edition?: string;
  /** UltraStar `#ALBUM`, else `song.json` `album` (#636). */
  album?: string;
  genre?: string;
  language?: string;
  year?: string;
  video: string | null;
  audio: string | null;
  originalAudio: string | null;
  instrumentalAudio: string | null;
  vocalsAudio: string | null;
  hasSeparation: boolean;
  /** Why the last vocal separation failed (#944); only while the song has no stems. */
  separationFailure?: SeparationFailure;
  cover: string | null;
  background: string | null;
  /** Changes with the content of a media file, by path; part of its URL (`services/mediaVersions.ts`). */
  mediaVersions?: Record<string, number>;
  /** The karaoke `.txt`; empty for a song without one (sheet music only, #568). */
  txtPath: string;
  txtContent: string;
  duration: number;
  /** What `GET /api/songs?search=` looks in, as written in the song (`utils/searchText.ts`). */
  searchString: string;
  /** Absolute path of the song folder, the only store for Melodiq and Melodiq Notes (#568). */
  folder: string;
  /** True when the song has a karaoke `.txt`; songs without one are listed only for Notes. */
  karaoke: boolean;
  /** Sheet music (MusicXML/MIDI) in the song folder, with `<score>.marks.json` bar marks. */
  folderScores: SongScore[];
  /** Audio in the song folder besides the mix and its stems (e.g. Notes recordings). */
  recordings: SongRecording[];
  /** Label per score file, from `song.json`. */
  labels: Record<string, string>;
  /** Hidden and renamed parts per score file, from `song.json` (#564). */
  partSettings: Record<string, ScorePartSettings>;
  /** Where a download on this server fetched the song from, from `song.json`. */
  source?: SongSource;
}

/**
 * Origin of a downloaded song (ADR-0015, Q41), kept in `song.json`; each field only when the
 * download had it. Missing for songs that were not downloaded on this server.
 */
export interface SongSource {
  /** USDB song id of the karaoke `.txt`. */
  usdbId?: string;
  /** YouTube page the audio (and video) came from. */
  youtubeUrl?: string;
}

/** How one part of a score shows on the Notes stage (#564); defaults are left out. */
export interface PartSetting {
  /** Left out of seats, the pult part list and the part count. */
  hidden?: true;
  /** A hidden part the synth plays as backing (default: muted). */
  playback?: 'synth';
  /** Display name instead of the part name in the score. */
  name?: string;
  /** Strum direction overrides of a guitar part (#634). */
  strum?: StrumSetting;
}

/** One stroke direction for a whole song or bar, or `auto` (score marks, then rhythm). */
export type StrumMode = 'auto' | 'down' | 'up';

/** Strum overrides of one part (#634): song-wide direction and per played bar (1-based). */
export interface StrumSetting {
  mode?: 'down' | 'up';
  bars?: Record<string, StrumMode>;
}

/** Part settings of one score, by part id. */
export type ScorePartSettings = Record<string, PartSetting>;

export interface SongScore {
  file: string;
  path: string;
  marksPath: string | null;
  mtimeMs: number;
}

interface SongRecording {
  file: string;
  path: string;
  mtimeMs: number;
}

/** A score in the song folder as clients see it. */
interface ClientSongScore {
  file: string;
  /** Media URL of the score file. */
  url: string | null;
  hasMarks: boolean;
  /** Free text shown instead of the file name (`song.json`), or null. */
  label: string | null;
  /** Hidden and renamed parts (`song.json`, #564). */
  parts: ScorePartSettings;
}

export type ClientSong = Omit<
  Song,
  | 'folderScores'
  | 'folder'
  | 'recordings'
  | 'labels'
  | 'partSettings'
  | 'mediaVersions'
  | 'searchString'
> & {
  scores: ClientSongScore[];
  recordings: { file: string; url: string | null }[];
  /** Set for a song of another device: where it is. */
  origin?: { hostId: string; name: string };
  /** Set instead of `txtContent` for a song that was listed without its `.txt`. */
  hasNotes?: boolean;
};

export interface DownloadJob {
  jobId: string;
  usdbId: string | null;
  artist: string;
  title: string;
  videoMode: 'stream' | 'mp4' | 'none';
  youtubeUrl: string | null;
  targetDir: string | null;
  safeName: string | null;
  skipAudio: boolean;
  audioFile: string | null;
  /** Existing song folder to download into; once done, the indexed song (also for new folders). */
  songId: string | null;
  /** The request named the song (`songId`), e.g. a new video: goes on without USDB's notes (#2261). */
  lyricsOptional?: boolean;
  /** False skips auto vocal separation for this download (Melodiq Notes needs no stems, #941). */
  autoSeparate: boolean;
  /** Queued with management rights: a missing yt-dlp is installed for this job (#1736). */
  mayInstallTools?: boolean;
  /** Queued with `allowSongEditing` and not `newSongsOnly`: may replace a song's files (#2227). */
  mayEditSongs?: boolean;
  /** Id of the key that queued the job and may cancel it (#2236). */
  requestedBy?: string;
  status: 'pending' | 'running' | 'done' | 'error';
  progress: number;
  log: string[];
  error: string | null;
  /** How often a server restart interrupted this job while it ran (#943). */
  restarts?: number;
  /** When the job became `done`/`error` (ms), set when the job queues are saved (#943). */
  finishedAt?: number;
}

/** A failed vocal separation (#944): `out-of-memory` when the system killed the tool. */
export interface SeparationFailure {
  reason: 'out-of-memory' | 'failed';
  message: string;
  /** ISO time of the failure. */
  at: string;
}

export interface SeparatorJob {
  jobId: string;
  type: 'separate' | 'full-sync' | 'install';
  songId?: string;
  songDir?: string;
  audioFile?: string;
  vocalsFile?: string | null;
  txtFile?: string;
  safeName?: string;
  /** Queued by a key without `allowSongEditing`: ends when the song has stems by then (#2232). */
  onlyFirstSeparation?: boolean;
  /** Id of the key that queued the job, or the download before it, and may cancel it (#2236). */
  requestedBy?: string;
  status: 'pending' | 'running' | 'done' | 'error';
  progress: number;
  log: string[];
  error: string | null;
  /** Set with `error` when a separation run fails (#944). */
  failure?: SeparationFailure;
  /** How often a server restart interrupted this job while it ran (#943). */
  restarts?: number;
  /** When the job became `done`/`error` (ms), set when the job queues are saved (#943). */
  finishedAt?: number;
}
