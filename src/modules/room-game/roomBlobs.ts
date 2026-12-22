/**
 * Large room content by reference [ID: MOD-ROOM-GAME-BLOBS]
 *
 * A room state is sent whole on every change, and the direct link refuses a message above about
 * 4 million characters. So large content (a drawing) stays out of the state: `put` sends it once,
 * in parts of `BLOB_PART_CHARS`, on its own channel and returns a reference for the state. Every
 * device keeps what it hears, so a device that becomes host already has it. A device that misses
 * a reference (late joiner, reload) asks for it with `need`, one at a time, which keeps the send
 * buffer small. The host answers the first request. A repeat is answered to the whole room by the
 * host, else by the holder whose random delay ends first; the others stay quiet. Content that
 * nobody sends is given up after `BLOB_MAX_REQUESTS`. The reference is a hash of the content,
 * so a part cannot replace other content. Content lives in memory until the state stops naming
 * it or the game ends.
 */
import type { RoomTransport } from './roomMessages';
import type { RoomRole } from './roomPeerRegistry';

/** Far below the direct link's limit, also with JSON escaping. */
export const BLOB_PART_CHARS = 200_000;
/** Bounds what a peer can make this device buffer (40 million characters). */
const MAX_BLOB_PARTS = 200;
/** A state can overtake its content, so the first request waits. */
export const BLOB_REQUEST_DELAY_MS = 1000;
/** Time without a part before the request is repeated; grows with each repeat. */
export const BLOB_RETRY_MS = 4000;
const BLOB_RETRY_MAX_MS = 20_000;
/** About three minutes; content sent later is still taken. */
export const BLOB_MAX_REQUESTS = 12;
/** A holder other than the host waits this long at least, plus up to the spread. */
export const BLOB_REPLY_DELAY_MS = 500;
export const BLOB_REPLY_SPREAD_MS = 2500;
/** Bounds the number of items that are still missing parts. */
export const BLOB_MAX_UNFINISHED = 32;

type BlobMessage =
  | {
      kind: 'part';
      from: string;
      id: string;
      index: number;
      total: number;
      data: string;
      to?: string;
    }
  | { kind: 'want'; from: string; id: string; retry: number };

const REF = /^blob:[0-9a-z]+-[0-9a-z]+$/;

export const isBlobRef = (value: string): boolean => REF.test(value);

/** Length plus a 53-bit string hash (cyrb53): the same content gives the same reference. */
export function blobRef(content: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < content.length; i++) {
    const code = content.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & b) + (a >>> 0);
  return `blob:${content.length.toString(36)}-${hash.toString(36)}`;
}

export interface RoomBlobsOptions {
  transport: RoomTransport;
  channel: string;
  playerId: string;
  isHost: boolean;
  /** For the reply delay (tests); default `Math.random`. */
  random?: () => number;
}

export class RoomBlobs {
  private readonly transport: RoomTransport;
  private readonly channel: string;
  private readonly playerId: string;
  private isHost: boolean;
  private readonly held = new Map<string, string>();
  private readonly incoming = new Map<string, { parts: string[]; count: number }>();
  /** Missing references in request order, with the number of requests sent for each. */
  private readonly missing = new Map<string, number>();
  /** What the last `need` named, and of that what was given up. */
  private named = new Set<string>();
  private readonly lost = new Set<string>();
  /** Delayed answers to repeated requests. */
  private readonly replies = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly random: () => number;
  private readonly listeners = new Set<() => void>();
  private unsubscribe: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private asking: string | null = null;
  private changes = 0;

  constructor({ transport, channel, playerId, isHost, random = Math.random }: RoomBlobsOptions) {
    this.random = random;
    this.transport = transport;
    this.channel = channel;
    this.playerId = playerId;
    this.isHost = isHost;
  }

  setHost(isHost: boolean): void {
    this.isHost = isHost;
  }

  /** From the party (kept peers): a device that becomes host answers as one, page open or not. */
  setRoomRole(role: RoomRole): void {
    this.isHost = role.hostId === this.playerId;
  }

  start(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = this.transport.subscribe(this.channel, (msg) =>
      this.receive(msg as BlobMessage | null | undefined),
    );
    this.schedule();
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.asking = null;
    for (const id of [...this.replies.keys()]) this.cancelReply(id);
  }

  get(ref: string): string | undefined {
    return this.held.get(ref);
  }

  /** Keeps `content`, sends it to the room and returns its reference. */
  put(content: string): string {
    const ref = blobRef(content);
    this.keep(ref, content);
    this.send(ref, content);
    return ref;
  }

  /**
   * `refs` is everything the current state names: asks the room for what this device does not
   * have, and releases what an earlier call named and this one does not (a new round of the
   * game). Content no call has named yet stays: it can arrive before the state that names it.
   */
  need(refs: readonly string[]): void {
    const next = new Set(refs);
    for (const ref of this.named) if (!next.has(ref)) this.forget(ref);
    this.named = next;
    for (const ref of next) {
      if (!this.held.has(ref) && !this.missing.has(ref) && !this.lost.has(ref)) {
        this.missing.set(ref, 0);
      }
    }
    this.schedule();
  }

  private forget(ref: string): void {
    this.held.delete(ref);
    this.missing.delete(ref);
    this.lost.delete(ref);
    this.incoming.delete(ref);
    this.cancelReply(ref);
    if (this.asking !== ref) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.asking = null;
  }

  /** For `useSyncExternalStore`: `version` rises whenever content arrives. */
  readonly onChange = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly version = (): number => this.changes;

  private publish(msg: BlobMessage): void {
    this.transport.publish(this.channel, msg);
  }

  private send(id: string, content: string, to?: string): void {
    const total = Math.max(1, Math.ceil(content.length / BLOB_PART_CHARS));
    for (let index = 0; index < total; index++) {
      const data = content.slice(index * BLOB_PART_CHARS, (index + 1) * BLOB_PART_CHARS);
      this.publish({
        kind: 'part',
        from: this.playerId,
        id,
        index,
        total,
        data,
        ...(to === undefined ? {} : { to }),
      });
    }
  }

  private keep(ref: string, content: string): void {
    this.incoming.delete(ref);
    if (this.held.has(ref)) return;
    this.held.set(ref, content);
    this.missing.delete(ref);
    this.lost.delete(ref);
    const answered = this.asking === ref;
    if (answered) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.asking = null;
    }
    this.changes++;
    for (const listener of [...this.listeners]) listener();
    // After an answer the next request goes at once: a late joiner misses dozens.
    this.schedule(answered ? 0 : BLOB_REQUEST_DELAY_MS);
  }

  private receive(msg: BlobMessage | null | undefined): void {
    if (!msg || msg.from === this.playerId || typeof msg.id !== 'string') return;
    if (msg.kind === 'want') this.answer(msg);
    else if (msg.kind === 'part') {
      // Someone is sending it: no second copy from here.
      this.cancelReply(msg.id);
      this.collect(msg);
    }
  }

  private answer({ from, id, retry }: Extract<BlobMessage, { kind: 'want' }>): void {
    const content = this.held.get(id);
    if (content === undefined) return;
    if (this.isHost) this.send(id, content, retry > 0 ? undefined : from);
    else if (retry > 0 && !this.replies.has(id)) {
      // To the whole room, so that the other holders see it and stay quiet.
      this.replies.set(
        id,
        setTimeout(
          () => {
            this.replies.delete(id);
            this.send(id, content);
          },
          BLOB_REPLY_DELAY_MS + this.random() * BLOB_REPLY_SPREAD_MS,
        ),
      );
    }
  }

  private cancelReply(id: string): void {
    clearTimeout(this.replies.get(id));
    this.replies.delete(id);
  }

  private collect({ id, index, total, data }: Extract<BlobMessage, { kind: 'part' }>): void {
    if (this.held.has(id) || typeof data !== 'string' || data.length > BLOB_PART_CHARS) return;
    if (!(total >= 1 && total <= MAX_BLOB_PARTS && index >= 0 && index < total)) return;
    let entry = this.incoming.get(id);
    if (!entry || entry.parts.length !== total) {
      if (!entry) this.makeRoom();
      entry = { parts: new Array<string>(total), count: 0 };
      this.incoming.set(id, entry);
    }
    if (entry.parts[index] === undefined) entry.count++;
    entry.parts[index] = data;
    if (entry.count < total) {
      // Parts are still coming: give them time before asking again.
      if (this.asking === id) this.wait(id);
      return;
    }
    const content = entry.parts.join('');
    this.incoming.delete(id);
    if (blobRef(content) === id) this.keep(id, content);
  }

  /** Drops the oldest unfinished item, except the one asked for, when too many are open. */
  private makeRoom(): void {
    if (this.incoming.size < BLOB_MAX_UNFINISHED) return;
    const oldest = [...this.incoming.keys()].find((id) => id !== this.asking);
    if (oldest !== undefined) this.incoming.delete(oldest);
  }

  /** Plans the next request, if something is missing and none is planned or open. */
  private schedule(delay: number = BLOB_REQUEST_DELAY_MS): void {
    if (!this.unsubscribe || this.timer !== undefined || this.missing.size === 0) return;
    this.timer = setTimeout(() => this.ask(), delay);
  }

  private ask(): void {
    this.timer = undefined;
    const next = this.missing.entries().next().value;
    if (!next) return;
    const [id, retry] = next;
    this.asking = id;
    this.missing.set(id, retry + 1);
    this.wait(id);
    this.publish({ kind: 'want', from: this.playerId, id, retry });
  }

  /** Without an answer the request goes to the end of the line, so one lost item blocks no other. */
  private wait(id: string): void {
    clearTimeout(this.timer);
    const retries = this.missing.get(id) ?? 1;
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        this.asking = null;
        this.missing.delete(id);
        if (retries < BLOB_MAX_REQUESTS) this.missing.set(id, retries);
        else this.lost.add(id);
        this.ask();
      },
      Math.min(BLOB_RETRY_MS * retries, BLOB_RETRY_MAX_MS),
    );
  }
}
