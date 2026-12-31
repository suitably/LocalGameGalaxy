/**
 * Processing a song on another of the owner's servers (ADR-0015 decision 4, scope `process`):
 * what both sides of it agree on. Only vocal separation exists; AI lyrics sync would be a second
 * type.
 */
export type ProcessType = 'separate';

export const isProcessType = (value: unknown): value is ProcessType => value === 'separate';

/** Why the other server does not take requests; null when it does. */
export type ProcessBlock = 'not_allowed' | 'not_installed' | 'no_library';

export interface ProcessCapability {
  available: boolean;
  reason: ProcessBlock | null;
  types: ProcessType[];
  /** Largest upload of one request. */
  maxBytes: number;
}

export interface ProcessFile {
  name: string;
  size: number;
  sha256: string;
}

export interface ProcessRequestBody {
  type: ProcessType;
  title: string;
  artist: string;
  /** Folder name of the song on the asking server, a suggestion. */
  folder: string;
  /** Name of the karaoke `.txt` among `files`. */
  txtFile: string;
  /** Name of the full recording among `files`; the stems must be made of exactly this one. */
  recording: string;
  files: ProcessFile[];
}

export type ProcessRequestState = 'upload' | 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

/** A request as the asking server sees it. */
export interface ProcessRequestView {
  id: string;
  state: ProcessRequestState;
  progress: number;
  error: string | null;
  /** Files still to upload (state `upload`). */
  missing: string[];
  /** With `done`: the song to fetch the stems from, and their file names in it. */
  songId: string | null;
  stems: { vocals: string; instrumental: string } | null;
}
