import type { ShareLyrics } from './lyrics';
import type { ShareSongMeta } from './remote/songMeta';

/**
 * The kinds of items a library share knows. A plugin registers its kind when it is loaded; a kind
 * nobody registered is neither shared nor copied to this server (#2600).
 */

const SHARE_ITEM_KINDS = ['song', 'tabletop'] as const;
export type ShareItemKind = (typeof SHARE_ITEM_KINDS)[number];

export const isShareItemKind = (value: unknown): value is ShareItemKind =>
  (SHARE_ITEM_KINDS as readonly unknown[]).includes(value);

/** One file of a shared item; `name` is relative to the item's folder, with forward slashes. */
export interface ShareFile {
  name: string;
  size: number;
  mtimeMs: number;
}

/** A library item in the manifest: enough to choose it and to see how large it is. */
export interface ShareItem {
  kind: ShareItemKind;
  id: string;
  title: string;
  /** Song artist or tabletop game author. */
  creator: string | null;
  /** Folder name on the sharing server, a suggestion for the copy. */
  folder: string;
  files: number;
  bytes: number;
  /** A song with separated vocals and instrumental; left out otherwise. */
  stems?: true;
  /** Songs only: what another host needs to list and play it without copying it. */
  song?: ShareSongMeta;
  /** Songs with notes only: lets another host offer to take the lyrics. */
  lyrics?: ShareLyrics;
}

export interface LocalFile extends ShareFile {
  path: string;
  /** What is shared instead of the file on disk; `size` is that of this text. */
  content?: Buffer;
}

export interface LocalItem {
  item: Omit<ShareItem, 'files' | 'bytes' | 'song' | 'lyrics'>;
  files: () => Promise<LocalFile[]>;
  /** What only the manifest tells about it; `files` are those it offers. */
  details?: (files: LocalFile[]) => Pick<ShareItem, 'song' | 'lyrics'>;
}

/** What a plugin shares, and where copies of it go on this host. */
export interface ShareKind {
  kind: ShareItemKind;
  /** Resolves once the library is read; half a list would pass as the whole one. */
  ready?: () => Promise<void>;
  list: () => LocalItem[];
  find: (id: string) => LocalItem | null;
  /** The folder of the item with this id, when it is already here. */
  folderOf?: (id: string) => string | null;
  /** Where folders of new items go; null when this server has no place for them. */
  targetRoot: () => string | null;
  /** Takes a folder that was copied into the library. */
  index: (folder: string) => Promise<void>;
}

/** Process-wide, like the loaded plugins: the port for paired hosts serves the same library. */
const registered = new Map<ShareItemKind, ShareKind>();

export function registerShareKind(kind: ShareKind): void {
  registered.set(kind.kind, kind);
}

/** Undefined when the plugin for it is not loaded. */
export const shareKind = (kind: ShareItemKind): ShareKind | undefined => registered.get(kind);

/** The registered kinds, songs first. */
export const shareKinds = (): ShareKind[] =>
  SHARE_ITEM_KINDS.flatMap((kind) => registered.get(kind) ?? []);
