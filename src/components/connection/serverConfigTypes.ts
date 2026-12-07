export interface BrowseResponse {
  current: string;
  dirs: string[];
  error?: string;
}

export interface DownloadDirResponse {
  downloadDir: string | null;
  error?: string;
}

export interface UsdbCredentialsResponse {
  username: string | null;
  hasPassword: boolean;
  error?: string;
}

export type DownloadMode = 'stream' | 'mp4' | 'none';

export interface ServerPreferencesResponse {
  defaultDownloadMode: DownloadMode;
  autoVocalSeparation: boolean;
  error?: string;
}

export type ConfigLoadStatus = 'idle' | 'loading' | 'loaded' | 'error';

/** What a server data folder holds (`server/src/core/dataFolders.ts`). */
export type DataFolderKind =
  'library' | 'download' | 'notes' | 'tabletop' | 'models' | 'config' | 'drawpot';

export interface DataFolder {
  kind: DataFolderKind;
  path: string;
}

/** `GET /api/config/data-folders`: folders that are not on a Docker volume (#942). */
export interface DataFolderCheckResponse {
  container: boolean;
  unmounted: DataFolder[];
}
