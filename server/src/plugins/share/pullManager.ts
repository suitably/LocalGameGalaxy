import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ShareItem, ShareItemKind } from './manifest';
import {
  fetchItem,
  fetchManifest,
  PullError,
  redeemShare,
  resolveShareUrl,
  stageFile,
  type RemoteShare,
} from './pullClient';
import {
  applyMerge,
  fitsSongFolder,
  isSongTxt,
  planMerge,
  readPatchable,
  stemHeaders,
  type StagedFile,
  type TxtPatch,
} from './pullMerge';
import { hostStore, type HostStore } from './hosts';
import { forgottenThere, openPairedShare } from './pairedShare';
import { fileNamesOnlyOwnFiles } from './process/songPaths';
import type { HostPairing } from './pairing';
import { keepSongId } from './keepSongId';
import { targetFolderName, targetPath } from './pullPlan';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache, refreshSongFolder } from '../../plugins/melodiq/services/scanner';
import { songCreationRoot } from '../../plugins/melodiq/services/songFolder';
import { ensureScanned } from '../../plugins/tabletop/routes/library';
import {
  parseGameFile,
  savedGamesRoot,
  upsertGameInCache,
} from '../../plugins/tabletop/services/scanner';

export type PullItemStatus =
  'pending' | 'running' | 'done' | 'present' | 'differs' | 'error' | 'cancelled';

export interface PullItemState {
  kind: ShareItemKind;
  id: string;
  title: string;
  /**
   * `present`: every file was already here with the same content. `differs`: nothing was added,
   * and some files are here with other content.
   */
  status: PullItemStatus;
  bytesDone: number;
  bytesTotal: number;
  error: string | null;
  /** Files of the other side that were left out: what is here differs and stays. */
  differs: string[];
}

export interface PullStatus {
  connected: boolean;
  /** Origin of the sharing server and when its share ends. */
  source: { url: string; expiresAt: number } | null;
  running: boolean;
  items: PullItemState[];
  /** Only in the answer to `connect`: not remembered, another key is pinned for that host. */
  clash?: boolean;
}

export type PullManifestItem = ShareItem & {
  /** The song is here, or a folder with the copy's name (it may hold another item). */
  folderExists: boolean;
};

export interface PullSelection {
  kind: ShareItemKind;
  id: string;
}

/** A larger karaoke `.txt` is none. */
const MAX_TXT_BYTES = 2 * 1024 * 1024;

/** Where an item's files go; null when this server has no place for that kind. */
function targetRoot(kind: ShareItemKind): string | null {
  if (kind === 'song') return songCreationRoot();
  ensureScanned();
  return savedGamesRoot();
}

/**
 * The folder an item goes to: that of the song with the same id, else one named like the other
 * side's. Null when this server has no place for that kind. Only the exact id counts: different
 * songs can share a former one (`findSongById`), and files would be added to the wrong song.
 */
function targetFolder(item: ShareItem): string | null {
  const song = item.kind === 'song' ? getSongCache().find((s) => s.id === item.id) : undefined;
  if (song && fs.existsSync(song.folder)) return song.folder;
  const root = targetRoot(item.kind);
  return root ? path.join(root, targetFolderName(item)) : null;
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
 * Runs `work` on the file of remembered hosts. A folder that cannot be written costs only the
 * remembering: a connection works without it, and its one-time code would be used up.
 */
function orUnremembered<T>(work: () => T): T | undefined {
  try {
    return work();
  } catch (e: unknown) {
    const reason = (e as NodeJS.ErrnoException).code ?? 'unknown error';
    console.warn(`[Share] The remembered devices could not be stored (${reason}).`);
    return undefined;
  }
}

/**
 * The pulling side of a library share (ADR-0015 decision 4, TWO-HOSTS slice 8), in memory: one
 * connection to a sharing server and one download job at a time. Items are copied one after
 * another; no file here is replaced, only a song's `.txt` may get the headers of added stems.
 */
export class PullManager {
  private share: RemoteShare | null = null;
  private items: PullItemState[] = [];
  private abort: AbortController | null = null;
  private manifest: ShareItem[] = [];

  constructor(readonly hosts: HostStore = hostStore) {}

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

  /**
   * Connects with a one-time code. The other host is remembered only when `remember` says so: its
   * answer alone never makes it a paired host.
   */
  async connect(
    address: string,
    code: string,
    pairing?: HostPairing,
    remember = false,
  ): Promise<PullStatus> {
    if (this.abort) throw new PullError('A download is running.');
    const url = await resolveShareUrl(address);
    const name = os.hostname().slice(0, 60);
    const { share, grant } = await redeemShare(
      url,
      code,
      name,
      remember ? orUnremembered(() => this.hosts.deviceId()) : undefined,
      remember ? pairing?.ownFingerprint() : undefined,
    );
    if (remember && grant && pairing?.clashes(grant.serverId, grant.link.fingerprint)) {
      // the code is used up: the connection stays, only nothing is remembered
      return { ...this.adopt(share), clash: true };
    }
    // a pairing that works is not touched by a code: whoever shares could name any paired host
    const keep =
      remember &&
      !!grant &&
      !!pairing?.confirmedHost(grant.serverId, grant.link.fingerprint) &&
      !(await forgottenThere(this.hosts, grant.serverId));
    if (remember && grant && !keep) {
      const { serverId: id, link, scopes } = grant;
      const { hostname, host } = new URL(url);
      const name = grant.name || host;
      orUnremembered(() =>
        this.hosts.save({ id, name, scopes, linkPort: link.port }, `${hostname}:${link.port}`),
      );
      // like the grant itself, a pin that cannot be stored costs only the remembering
      await pairing
        ?.accept({ id, name, scopes }, link)
        .catch(() => console.warn('[Share] The fingerprint could not be stored.'));
    }
    return this.adopt(share);
  }

  /** Connects to a paired host, without a code; `address` when it has a new one. */
  async connectRemembered(id: string, address?: string): Promise<PullStatus> {
    if (this.abort) throw new PullError('A download is running.');
    const share = await openPairedShare(this.hosts, id, address);
    // kept only once it worked: a typing mistake must not fill the list
    return this.adopt(share);
  }

  private adopt(share: RemoteShare): PullStatus {
    this.share = share;
    this.items = [];
    this.manifest = [];
    return this.status();
  }

  /** The host was forgotten: a connection to it ends, with what it is copying. */
  forgot(hostId: string): void {
    if (this.share?.hostId === hostId) this.disconnect();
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
    return this.manifest.map(({ song: _song, ...item }) => {
      const folder = targetFolder(item);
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
      differs: [],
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
    const folder = targetFolder(item);
    if (!folder) throw new PullError('This server has no library folder for songs yet.');
    const detail = await fetchItem(share, item.kind, item.id, signal);
    const isSong = item.kind === 'song';
    const plan = await planMerge(folder, detail.files, isSong, signal);
    state.bytesTotal = detail.files.reduce((sum, f) => sum + f.size, 0);
    state.differs = plan.differs.map((f) => f.name);
    let before = state.bytesTotal - plan.missing.reduce((sum, f) => sum + f.size, 0);
    state.bytesDone = before;
    const stage = (file: (typeof detail.files)[number]) =>
      stageFile(share, detail, file, targetPath(folder, file.name), {
        signal,
        onProgress: (bytes) => {
          state.bytesDone = before + bytes;
        },
      });

    // everything is downloaded next to its place first: a failed copy changes nothing
    const staged: StagedFile[] = [];
    for (const file of plan.missing) {
      const part = await stage(file);
      before += file.size;
      // a `.txt` of another device must not reach for other files here, whatever kind of item
      const foreign = /\.txt$/i.test(file.name) && !(await fileNamesOnlyOwnFiles(part));
      if (foreign || (isSong && !(await fitsSongFolder(folder, file.name, part, plan.differs)))) {
        await fs.promises.rm(part, { force: true });
        state.differs.push(file.name);
      } else staged.push({ part, target: targetPath(folder, file.name) });
    }

    const patches: TxtPatch[] = [];
    const usable = new Set([...plan.same, ...plan.missing].map((f) => f.name));
    const texts = plan.differs.filter((f) => isSongTxt(f.name) && f.size <= MAX_TXT_BYTES);
    for (const file of plan.stemsFit ? texts : []) {
      const target = targetPath(folder, file.name);
      const ours = await readPatchable(target);
      if (ours === null) continue;
      const part = await stageFile(share, detail, file, target, { signal });
      const theirs = await fs.promises.readFile(part, 'utf-8');
      await fs.promises.rm(part, { force: true });
      const headers = stemHeaders(
        ours,
        theirs,
        usable,
        (name) => fs.existsSync(path.resolve(folder, name)) || usable.has(name),
      );
      if (headers) patches.push({ path: target, headers });
    }

    signal.throwIfAborted();
    if (staged.length === 0 && patches.length === 0) {
      return state.differs.length > 0 ? 'differs' : 'present';
    }
    const isNew = isSong && !getSongCache().some((s) => path.resolve(s.folder) === folder);
    await applyMerge(folder, staged, patches);
    await indexItem(item.kind, folder);
    if (isNew) await keepSongId(folder, item.id);
    return 'done';
  }
}

export const pullManager = new PullManager();
