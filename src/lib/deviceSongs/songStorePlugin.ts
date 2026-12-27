/**
 * The Android app's song store [ID: LIB-DEVICE-SONGS-PLUGIN]
 * (docs/tasks/ANDROID-SONG-HOST.md; native side: `SongStorePlugin.java`).
 *
 * Song folders in the app's private storage, yt-dlp, and requests to USDB, which a page cannot
 * send itself (no CORS). Browsers and apps without the plugin have none: `hasSongStore()`.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface StoredFile {
  /** Relative to the songs folder, with `/`: `ABBA - Waterloo/ABBA - Waterloo.txt`. */
  path: string;
  size: number;
  /** Milliseconds since 1970. */
  modified: number;
}

export interface FoundVideo {
  id: string;
  title: string;
  /** Seconds. */
  duration: number;
  uploader: string;
}

/** The pages of usdb.animux.de the plugin asks; it knows no other address. */
export type UsdbPage = { page: 'list' } | { page: 'gettxt'; songId: string };

/** `code` of a rejected call when USDB wants a login: none stored, or it is refused. */
export const USDB_LOGIN_REQUIRED = 'LOGIN_REQUIRED';

export interface SongStorePlugin {
  /** `root` is the absolute path of the songs folder. Hidden files are left out. */
  list(): Promise<{ root: string; files: StoredFile[] }>;
  /** Replaces the file as a whole; creates its folder. */
  writeText(options: { path: string; text: string }): Promise<void>;
  removeFolder(options: { folder: string }): Promise<void>;
  /** Recording and thumbnail of a video as `<name>.m4a` and `<name>-cover.jpg` in `folder`. */
  downloadAudio(options: {
    jobId: string;
    videoId: string;
    folder: string;
    name: string;
  }): Promise<{ audio: string; cover: string | null }>;
  cancelDownload(options: { jobId: string }): Promise<void>;
  searchVideos(options: { query: string; limit: number }): Promise<{ videos: FoundVideo[] }>;
  usdbAccount(): Promise<{ username: string | null }>;
  /** Signs in and keeps the login, encrypted; rejects with `USDB_LOGIN_REQUIRED` when refused. */
  usdbLogin(options: { username: string; password: string }): Promise<void>;
  usdbLogout(): Promise<void>;
  /** Posts `form` with the stored login; `freshLogin` signs in again first. */
  usdbRequest(
    options: UsdbPage & { form: string; freshLogin?: boolean },
  ): Promise<{ status: number; body: string }>;
  addListener(
    event: 'downloadProgress',
    listener: (event: { jobId: string; percent: number }) => void,
  ): Promise<PluginListenerHandle>;
}

export const SongStore = registerPlugin<SongStorePlugin>('SongStore');

/** True in an app that can store songs itself. */
export const hasSongStore = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SongStore');

/**
 * Address of a stored file for the page. The native bridge only puts its prefix before the path,
 * so `#`, `?` and `%` in song names have to be encoded here.
 */
export const storedFileUrl = (root: string, path: string): string =>
  Capacitor.convertFileSrc(`${root}/${path}`.split('/').map(encodeURIComponent).join('/'));
