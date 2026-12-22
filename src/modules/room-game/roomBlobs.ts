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
 * nobody sends is given up (`isLost`) after `BLOB_MAX_REQUESTS`; `retryLost` asks again (a
 * player is back, the host changed). The reference is a hash of the content, so a part cannot
 * replace other content. Content lives in memory until the state stops naming it or the game
 * ends. What a peer can make this device buffer is bounded (answers: `blobAnswerLimit.ts`).
 */
import type { RoomTransport } from './roomMessages';
import type { RoomRole } from './roomPeerRegistry';
import { createAnswerLimit } from './blobAnswerLimit';
import { BlobAssembly } from './blobAssembly';

/** Far below the direct link's limit, also with JSON escaping. */
export const BLOB_PART_CHARS = 200_000;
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
/**
 * Bounds complete content from others that no state names. A device whose page is closed hears
 * a whole game this way, so this is far above a large one (10 players: 50 drawings).
 */
export const BLOB_MAX_UNNAMED = 256;
const BLOB_MAX_UNNAMED_CHARS = 50_000_000;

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
  private readonly incoming = new BlobAssembly();
  /** Held content from others that no `need` has named, oldest first. */
  private readonly unnamed = new Set<string>();
  private readonly mayAnswer = createAnswerLimit();
  private hostId: string | null = null;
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
    const changed = this.hostId !== null && this.hostId !== role.hostId;
    this.hostId = role.hostId;
    if (changed) this.retryLost();
  }

  /** True once this device stopped asking for `ref`. */
  isLost(ref: string): boolean {
    return this.lost.has(ref);
  }

  /** Asks again for what was given up: who holds it may be back. */
  retryLost(): void {
    if (this.lost.size === 0) return;
    for (const ref of this.lost) this.missing.set(ref, 0);
    this.lost.clear();
    this.changed();
    this.schedule();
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
    this.keep(ref, content, true);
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
      this.unnamed.delete(ref);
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
    this.unnamed.delete(ref);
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

  private changed(): void {
    this.changes++;
    for (const listener of [...this.listeners]) listener();
  }

  private keep(ref: string, content: string, own: boolean): void {
    this.incoming.delete(ref);
    if (own) this.unnamed.delete(ref);
    if (this.held.has(ref)) return;
    this.held.set(ref, content);
    if (!own && !this.named.has(ref)) {
      this.unnamed.add(ref);
      this.trimUnnamed();
    }
    this.missing.delete(ref);
    this.lost.delete(ref);
    const answered = this.asking === ref;
    if (answered) {
      clearTimeout(this.timer);
      this.timer = undefined;
      this.asking = null;
    }
    this.changed();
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

  private trimUnnamed(): void {
    let chars = 0;
    for (const ref of this.unnamed) chars += this.held.get(ref)?.length ?? 0;
    for (const ref of this.unnamed) {
      if (this.unnamed.size <= BLOB_MAX_UNNAMED && chars <= BLOB_MAX_UNNAMED_CHARS) return;
      chars -= this.held.get(ref)?.length ?? 0;
      this.held.delete(ref);
      this.unnamed.delete(ref);
    }
  }

  private answer({ from, id, retry }: Extract<BlobMessage, { kind: 'want' }>): void {
    const content = this.held.get(id);
    if (content === undefined) return;
    if (this.isHost) {
      if (this.mayAnswer(from, id)) this.send(id, content, retry > 0 ? undefined : from);
    } else if (retry > 0 && !this.replies.has(id) && this.mayAnswer(from, id)) {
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
    const content = this.incoming.add(id, index, total, data, this.asking);
    // Parts are still coming: give them time before asking again.
    if (content === undefined) {
      if (this.asking === id) this.wait(id);
    } else if (blobRef(content) === id) this.keep(id, content, false);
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
        else {
          this.lost.add(id);
          this.changed();
        }
        this.ask();
      },
      Math.min(BLOB_RETRY_MS * retries, BLOB_RETRY_MAX_MS),
    );
  }
}
