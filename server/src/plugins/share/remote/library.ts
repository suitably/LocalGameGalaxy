import type { Song } from '../../../core/types';
import { hostStore, type HostStore } from '../hosts';
import {
  auth,
  failure,
  fetchManifest,
  ForgottenError,
  openRememberedShare,
  resolveShareUrl,
  UnreachableError,
  type RemoteShare,
} from '../pullClient';
import { MEDIA_KEYS } from './songMeta';
import {
  dueCheck,
  visibleRemoteSongs,
  type AwayReason,
  type Intervals,
  type PeerSongs,
  type PeerState,
  type PeerTimes,
  type RemoteSong,
  type VisibleSong,
} from './view';

const DEFAULTS: Intervals & { idleMs: number; answerMs: number } = {
  pingMs: 10_000,
  listMs: 5 * 60_000,
  revokedMs: 10 * 60_000,
  /** A stream without a byte for this long counts as a lost connection. */
  idleMs: 15_000,
  /** How long the other host may take to start answering for a file. */
  answerMs: 10_000,
};

interface Peer extends PeerSongs, PeerTimes {
  /** The secret the connection was made with: a new pairing starts again. */
  secret: string;
  share: RemoteShare | null;
  songs: Map<string, RemoteSong>;
  busy: Promise<void> | null;
}

export interface RemoteDeviceStatus {
  hostId: string;
  name: string;
  state: PeerState;
  reason: AwayReason | null;
}

/**
 * The songs of the devices that remember this server (scope `pull`), in memory only: their lists,
 * whether they answer, and their files passed through. Nothing is asked while nobody looks; a
 * request for the list or the state refreshes what is due.
 */
export class RemoteLibrary {
  private readonly peers = new Map<string, Peer>();
  private readonly times: typeof DEFAULTS;
  /** Grows whenever the list of songs may have changed. */
  private changes = 0;

  constructor(
    readonly hosts: HostStore = hostStore,
    options: Partial<typeof DEFAULTS> = {},
    private readonly now: () => number = Date.now,
  ) {
    this.times = { ...DEFAULTS, ...options };
  }

  /** Follows the remembered hosts: forgotten and switched-off ones leave at once. */
  private sync(): void {
    const wanted = new Set<string>();
    for (const info of this.hosts.list()) {
      const host = this.hosts.get(info.id);
      if (!host || !info.showSongs || !info.scopes.includes('pull')) continue;
      wanted.add(info.id);
      const peer = this.peers.get(info.id);
      if (peer?.secret === host.secret) continue;
      if (peer?.songs.size) this.changes++;
      this.peers.set(info.id, {
        hostId: info.id,
        name: info.name,
        secret: host.secret,
        state: 'unknown',
        reason: null,
        checkedAt: 0,
        listedAt: 0,
        share: null,
        songs: new Map(),
        busy: null,
      });
    }
    for (const [id, peer] of this.peers) {
      if (wanted.has(id)) continue;
      this.peers.delete(id);
      if (peer.songs.size) this.changes++;
    }
  }

  /** Asks what is due; resolves when the devices answered. Never rejects. */
  async refresh(): Promise<void> {
    this.sync();
    await Promise.all([...this.peers.values()].map((peer) => this.check(peer)));
  }

  /** `refresh`, but gives the caller its turn back after `waitMs`. */
  async refreshWithin(waitMs: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      this.refresh(),
      new Promise<void>((resolve) => (timer = setTimeout(resolve, waitMs))),
    ]);
    clearTimeout(timer);
  }

  private check(peer: Peer): Promise<void> {
    const due = dueCheck(peer, this.now(), this.times);
    if (!peer.busy && due) {
      peer.busy = this.ask(peer, due)
        .catch((e: unknown) => this.away(peer, e))
        .finally(() => {
          peer.busy = null;
        });
    }
    return peer.busy ?? Promise.resolve();
  }

  private async connect(peer: Peer): Promise<RemoteShare> {
    const host = this.hosts.get(peer.hostId);
    if (!host) throw new ForgottenError('This device is not remembered.');
    const url = await resolveShareUrl(host.url);
    peer.share = await openRememberedShare(url, host);
    return peer.share;
  }

  private async ask(peer: Peer, due: 'list' | 'ping'): Promise<void> {
    if (due === 'ping' && peer.share && (await this.ping(peer.share))) {
      peer.checkedAt = this.now();
      return;
    }
    // no session yet, or it ended (the other server restarted, or revoked this one)
    const share = due === 'list' && peer.share ? peer.share : await this.connect(peer);
    let items;
    try {
      items = await fetchManifest(share);
    } catch (e: unknown) {
      if (e instanceof UnreachableError) throw e;
      items = await fetchManifest(await this.connect(peer));
    }
    const songs = new Map<string, RemoteSong>();
    for (const item of items) {
      if (!item.song) continue;
      songs.set(item.id, {
        id: item.id,
        title: item.title,
        artist: item.creator ?? '',
        meta: item.song,
      });
    }
    const same =
      peer.state === 'online' && JSON.stringify([...peer.songs]) === JSON.stringify([...songs]);
    peer.songs = songs;
    peer.state = 'online';
    peer.reason = null;
    peer.checkedAt = peer.listedAt = this.now();
    if (!same) this.changes++;
  }

  private async ping(share: RemoteShare): Promise<boolean> {
    const res = await fetch(`${share.url}/api/share/ping`, {
      headers: auth(share),
      redirect: 'error',
      signal: AbortSignal.timeout(this.times.answerMs),
    }).catch(() => {
      throw new UnreachableError('The other server did not answer.');
    });
    await res.body?.cancel();
    return res.ok;
  }

  private away(peer: Peer, error: unknown): void {
    const reason: AwayReason = error instanceof ForgottenError ? 'revoked' : 'unreachable';
    if (peer.state !== 'away' || peer.reason !== reason) this.changes++;
    peer.state = 'away';
    peer.reason = reason;
    peer.share = null;
    peer.checkedAt = this.now();
  }

  revision(): number {
    return this.changes;
  }

  devices(): RemoteDeviceStatus[] {
    this.sync();
    return [...this.peers.values()].map(({ hostId, name, state, reason }) => ({
      hostId,
      name,
      state,
      reason,
    }));
  }

  /** The listed songs: those of reachable devices that are not in `local`. */
  songs(local: Pick<Song, 'id' | 'legacyId'>[]): VisibleSong[] {
    this.sync();
    return visibleRemoteSongs(local, this.peers.values());
  }

  find(songId: string, local: Pick<Song, 'id' | 'legacyId'>[]): VisibleSong | null {
    return this.songs(local).find((v) => v.song.id === songId) ?? null;
  }

  /**
   * One file of a listed song, asked from its device with the caller's `Range`. Only the files the
   * device named for this song can be asked for. The answer's body is the device's, byte by byte.
   */
  async openFile(
    hostId: string,
    songId: string,
    name: string,
    range: string | undefined,
    signal: AbortSignal,
  ): Promise<Response | null> {
    this.sync();
    const peer = this.peers.get(hostId);
    if (peer?.state === 'unknown') await this.check(peer);
    const meta = peer?.state === 'online' ? peer.songs.get(songId)?.meta : undefined;
    if (!peer || !meta) return null;
    if (name !== meta.txt && !MEDIA_KEYS.some((key) => meta.media[key] === name)) return null;

    const abort = new AbortController();
    const cancel = () => abort.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const get = async (share: RemoteShare) => {
      const timer = setTimeout(cancel, this.times.answerMs);
      try {
        const url = `${share.url}/api/share/items/song/${encodeURIComponent(songId)}/file`;
        return await fetch(`${url}?name=${encodeURIComponent(name)}`, {
          headers: { ...auth(share), ...(range ? { Range: range } : {}) },
          redirect: 'error',
          signal: abort.signal,
        });
      } catch (e: unknown) {
        if (signal.aborted) throw e;
        throw new UnreachableError('The other server did not answer.');
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      let res = await get(peer.share ?? (await this.connect(peer)));
      if (res.status === 401) res = await get(await this.connect(peer));
      if (res.status === 401) throw new ForgottenError('The share has ended.');
      if (!res.ok && res.status !== 416 && res.status !== 404) throw await failure(res);
      return new Response(res.body && this.watched(peer, res.body, signal, cancel), {
        status: res.status,
        headers: res.headers,
      });
    } catch (e: unknown) {
      if (!signal.aborted) this.away(peer, e);
      throw e;
    }
  }

  /** The body, ending with an error when the device stops sending; a slow reader is fine. */
  private watched(
    peer: Peer,
    body: ReadableStream<Uint8Array>,
    signal: AbortSignal,
    cancel: () => void,
  ): ReadableStream<Uint8Array> {
    const reader = body.getReader();
    return new ReadableStream<Uint8Array>({
      pull: async (controller) => {
        const timer = setTimeout(cancel, this.times.idleMs);
        try {
          const { done, value } = await reader.read();
          if (done) controller.close();
          else controller.enqueue(value);
        } catch (e: unknown) {
          if (!signal.aborted) this.away(peer, new UnreachableError('The connection was lost.'));
          controller.error(e);
        } finally {
          clearTimeout(timer);
        }
      },
      cancel: async () => {
        cancel();
        await reader.cancel().catch(() => undefined);
      },
    });
  }
}

export const remoteLibrary = new RemoteLibrary();

