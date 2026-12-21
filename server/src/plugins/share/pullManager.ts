import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ShareItem, ShareItemKind } from './manifest';
import {
  downloadFile,
  fetchItem,
  fetchManifest,
  PullError,
  redeemShare,
  resolveShareUrl,
  type RemoteShare,
} from './pullClient';
import { targetFolderName, targetPath } from './pullPlan';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { refreshSongFolder } from '../../plugins/melodiq/services/scanner';
import { songCreationRoot } from '../../plugins/melodiq/services/songFolder';
import { ensureScanned } from '../../plugins/tabletop/routes/library';
import {
  parseGameFile,
  savedGamesRoot,
  upsertGameInCache,
} from '../../plugins/tabletop/services/scanner';

export type PullItemStatus = 'pending' | 'running' | 'done' | 'present' | 'error' | 'cancelled';

export interface PullItemState {
  kind: ShareItemKind;
  id: string;
  title: string;
  /** `present`: every file was already here with the same content, nothing was downloaded. */
  status: PullItemStatus;
  bytesDone: number;
  bytesTotal: number;
  error: string | null;
}

export interface PullStatus {
  connected: boolean;
  /** Origin of the sharing server and when its share ends. */
  source: { url: string; expiresAt: number } | null;
  running: boolean;
  items: PullItemState[];
}

export type PullManifestItem = ShareItem & {
  /** A folder with the copy's name already exists here (it may be this item or another one). */
  folderExists: boolean;
};

export interface PullSelection {
  kind: ShareItemKind;
  id: string;
}

/** Where an item's files go; null when this server has no place for that kind. */
export function targetRoot(kind: ShareItemKind): string | null {
  if (kind === 'song') return songCreationRoot();
  ensureScanned();
  return savedGamesRoot();
}

async function indexItem(kind: ShareItemKind, folder: string): Promise<void> {
  if (kind === 'song') {
    await refreshSongFolder(folder);
    return;
  }
  for (const name of await fs.promises.readdir(folder)) {
    if (!name.toLowerCase().endsWith('.json')) continue;
    const entry = await parseGameFile(path.join(folder, name));
    if (entry) upsertGameInCache(entry);
  }
}

/**
 * The pulling side of a library share (ADR-0015 decision 4, TWO-HOSTS slice 8), in memory: one
 * connection to a sharing server and one download job at a time. Items are copied one after
 * another; nothing here is overwritten.
 */
export class PullManager {
  private share: RemoteShare | null = null;
  private items: PullItemState[] = [];
  private abort: AbortController | null = null;
  private manifest: ShareItem[] = [];

  private live(): RemoteShare | null {
    if (this.share && this.share.expiresAt <= Date.now() && !this.abort) this.share = null;
    return this.share;
  }

  status(): PullStatus {
    const share = this.live();
    return {
      connected: share !== null,
      source: share ? { url: share.url, expiresAt: share.expiresAt } : null,
      running: this.abort !== null,
      items: this.items.map((i) => ({ ...i })),
    };
  }

  async connect(address: string, code: string): Promise<PullStatus> {
    if (this.abort) throw new PullError('A download is running.');
    const url = await resolveShareUrl(address);
    this.share = await redeemShare(url, code, os.hostname().slice(0, 60));
    this.items = [];
    this.manifest = [];
    return this.status();
  }

  disconnect(): PullStatus {
    this.cancel();
    this.share = null;
    this.manifest = [];
    return this.status();
  }

  private require(): RemoteShare {
    const share = this.live();
    if (!share) throw new PullError('Not connected to a shared library.');
    return share;
  }

  async list(): Promise<PullManifestItem[]> {
    this.manifest = await fetchManifest(this.require());
    return this.manifest.map((item) => {
      const root = targetRoot(item.kind);
      const folder = root ? path.join(root, targetFolderName(item)) : null;
      return { ...item, folderExists: folder !== null && fs.existsSync(folder) };
    });
  }

  /** Starts copying the chosen items; resolves at once, progress is read with `status()`. */
  async start(selection: PullSelection[]): Promise<PullStatus> {
    const share = this.require();
    if (this.abort) throw new PullError('A download is running.');
    if (this.manifest.length === 0) this.manifest = await fetchManifest(share);
    const chosen = this.manifest.filter((item) =>
      selection.some((s) => s.kind === item.kind && s.id === item.id),
    );
    if (chosen.length === 0) throw new PullError('Nothing chosen that the other server shares.');
    this.items = chosen.map((item) => ({
      kind: item.kind,
      id: item.id,
      title: item.title,
      status: 'pending',
      bytesDone: 0,
      bytesTotal: item.bytes,
      error: null,
    }));
    const abort = new AbortController();
    this.abort = abort;
    void this.run(share, chosen, this.items, abort.signal).finally(() => {
      if (this.abort === abort) this.abort = null;
    });
    return this.status();
  }

  cancel(): PullStatus {
    this.abort?.abort();
    return this.status();
  }

  private async run(
    share: RemoteShare,
    chosen: ShareItem[],
    states: PullItemState[],
    signal: AbortSignal,
  ): Promise<void> {
    for (const [index, item] of chosen.entries()) {
      const state = states[index];
      if (signal.aborted) {
        state.status = 'cancelled';
        continue;
      }
      state.status = 'running';
      try {
        state.status = await this.copyItem(share, item, state, signal);
      } catch (e: unknown) {
        if (signal.aborted) state.status = 'cancelled';
        else {
          state.status = 'error';
          state.error = e instanceof PullError ? e.message : 'The copy failed.';
          if (!(e instanceof PullError)) console.warn('[Share] Pull failed:', e);
        }
      }
    }
  }

  private async copyItem(
    share: RemoteShare,
    item: ShareItem,
    state: PullItemState,
    signal: AbortSignal,
  ): Promise<PullItemStatus> {
    const root = targetRoot(item.kind);
    if (!root) throw new PullError('This server has no library folder for songs yet.');
    const detail = await fetchItem(share, item.kind, item.id, signal);
    const folder = path.join(root, targetFolderName(detail));
    state.bytesTotal = detail.files.reduce((sum, f) => sum + f.size, 0);
    let before = 0;
    let downloaded = 0;
    for (const file of detail.files) {
      const outcome = await downloadFile(share, detail, file, targetPath(folder, file.name), {
        signal,
        onProgress: (bytes) => {
          state.bytesDone = before + bytes;
        },
      });
      before += file.size;
      state.bytesDone = before;
      if (outcome === 'downloaded') downloaded += 1;
    }
    if (downloaded === 0) return 'present';
    await indexItem(item.kind, folder);
    return 'done';
  }
}

export const pullManager = new PullManager();
