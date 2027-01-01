import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ShareItem, ShareItemKind } from './manifest';
import {
  fetchItem,
  fetchManifest,
  openRememberedShare,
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
import { keepSongId } from './keepSongId';
import { targetPath } from './pullPlan';
import { indexItem, targetFolder } from './pullTargets';
import { stemCandidates } from './stemMatch';
import { StemOfferCheck, type StemOffersState } from './stemOffers';
import { copyStems, type StemChoice } from './stemPull';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../plugins/melodiq/services/scanner';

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
}

export type PullManifestItem = ShareItem & {
  /** The song is here, or a folder with the copy's name (it may hold another item). */
  folderExists: boolean;
};

export interface PullSelection {
  kind: ShareItemKind;
  id: string;
  /**
   * Only the stems of a song that is here: `add` when they fit its recording, `replace` to take
   * their version otherwise. Without it the item is copied as a whole and nothing is replaced.
   */
  stems?: StemChoice;
}

type ChosenItem = ShareItem & { choice?: StemChoice };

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
 * The one exception is asked for by name: `stems: 'replace'` takes their version of a song.
 */
export class PullManager {
  private share: RemoteShare | null = null;
  private items: PullItemState[] = [];
  private abort: AbortController | null = null;
  private manifest: ShareItem[] = [];
  private stemCheck: StemOfferCheck | null = null;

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

  async connect(address: string, code: string): Promise<PullStatus> {
    if (this.abort) throw new PullError('A download is running.');
    const url = await resolveShareUrl(address);
    const name = os.hostname().slice(0, 60);
    const { share, grant } = await redeemShare(
      url,
      code,
      name,
      orUnremembered(() => this.hosts.deviceId()),
    );
    if (grant) {
      const { serverId: id, ...rest } = grant;
      orUnremembered(() =>
        this.hosts.save({ ...rest, id, name: grant.name || new URL(url).host, url }),
      );
    }
    return this.adopt(share);
  }

  /** Connects to a remembered host, without a code; `address` when it has a new one. */
  async connectRemembered(id: string, address?: string): Promise<PullStatus> {
    if (this.abort) throw new PullError('A download is running.');
    const host = this.hosts.get(id);
    if (!host) throw new PullError('This device is not remembered.');
    const url = await resolveShareUrl(address || host.url);
    const share = await openRememberedShare(url, host);
    orUnremembered(() => this.hosts.used(id, url));
    return this.adopt(share);
  }

  /** Songs here without stems that the other host has with stems; starts comparing once. */
  stemOffers(): StemOffersState {
    const share = this.require();
    this.stemCheck ??= new StemOfferCheck(share, async () =>
      this.manifest.length > 0 ? this.manifest : (this.manifest = await fetchManifest(share)),
    );
    return this.stemCheck.state();
  }

  private adopt(share: RemoteShare): PullStatus {
    this.stemCheck?.stop();
    this.stemCheck = null;
    this.share = share;
    this.items = [];
    this.manifest = [];
    return this.status();
  }

  disconnect(): PullStatus {
    this.cancel();
    this.stemCheck?.stop();
    this.stemCheck = null;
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
    const choices = new Map(selection.map((s) => [`${s.kind}:${s.id}`, s.stems]));
    const chosen = this.manifest
      .filter((item) => choices.has(`${item.kind}:${item.id}`))
      .map((item) => ({ ...item, choice: choices.get(`${item.kind}:${item.id}`) }));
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
    chosen: ChosenItem[],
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
        state.status = item.choice
          ? await this.copySongStems(share, item, item.choice, state, signal)
          : await this.copyItem(share, item, state, signal);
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

  private async copySongStems(
    share: RemoteShare,
    item: ShareItem,
    choice: StemChoice,
    state: PullItemState,
    signal: AbortSignal,
  ): Promise<PullItemStatus> {
    const [candidate] = stemCandidates(getSongCache(), [item]);
    if (!candidate) return 'present';
    const result = await copyStems(share, candidate, choice, {
      signal,
      onProgress: (done, total) => {
        state.bytesDone = done;
        state.bytesTotal = total;
      },
    });
    state.differs = result.differs;
    if (result.status === 'done') await indexItem('song', candidate.song.folder);
    return result.status;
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
    const plan = await planMerge(folder, detail.files, isSong);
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
      if (isSong && !(await fitsSongFolder(folder, file.name, part, plan.differs))) {
        await fs.promises.rm(part, { force: true });
        state.differs.push(file.name);
      } else staged.push({ part, target: targetPath(folder, file.name) });
    }

    const patches: TxtPatch[] = [];
    const usable = new Set([...plan.same, ...plan.missing].map((f) => f.name));
    for (const file of plan.stemsFit ? plan.differs.filter((f) => isSongTxt(f.name)) : []) {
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
