/**
 * The free Spieltisch goes on after a host change [ID: LOGIC-TABLETOP-TABLE-MIRROR] (ADR-0015)
 *
 * Phones only hold a redacted table (`privateHandChannel.ts`), so the device that runs the table
 * sends the whole one to the device the party decided on (`RoomRole.mirrorTo`: the chosen standby
 * or the player the room is handed to), sealed with that device's known key: once in full, then as
 * deltas (`stateDelta.ts`). Without WebCrypto nothing is sent. The receiver keeps it in memory
 * only and shows nothing of it until the party makes it host.
 *
 * The peer is kept in the room-peer registry, so it follows the room also while no page shows the
 * table. `isHost` says which device runs the table: a new host only once it has it, and the old
 * one until the new one says it runs it (`running`).
 */
import { nextHostEpoch, type RoomRole, type RoomTransport } from '../../../modules/room-game';
import { SealChannel, isSealingSupported, type SealedBox } from '../../../modules/room-game/sealed';
import { CHUNK_CHARS, MAX_CHUNKS } from '../../../lib/webrtc/qrLink/chunking';
import { applyGameDelta, diffGame, type GameDelta } from './stateDelta';
import type { TabletopGameDefinition } from './types';

export type TableMirrorMessage =
  /** Asks for what the sender lacks: the table, or who runs it. */
  | { kind: 'hello'; from: string }
  /** The room's host runs the table. */
  | { kind: 'running'; from: string }
  | { kind: 'mirror'; from: string; to: string; box: SealedBox };

/** What a box holds; everything that decides whether it is used is inside. */
type Body = {
  from: string;
  to: string;
  channel: string;
  /** The host run (`nextHostEpoch`), so an older host's copy never replaces a newer one. */
  run: number;
  seq: number;
} & ({ table: TabletopGameDefinition } | { delta: GameDelta });

export interface TableMirrorOptions {
  transport: RoomTransport;
  channel: string;
  playerId: string;
  isHost: boolean;
  /** This device's lasting key pair, the one the room knows it by (`deviceSealKeys`). */
  keyPair?: Promise<CryptoKeyPair | null>;
  supported?: boolean;
}

/** What the direct connection carries in one message (`chunking.ts`). */
const MAX_MESSAGE_CHARS = CHUNK_CHARS * MAX_CHUNKS;
/** The message around the sealed box: names, ids and the box's IV. */
const ENVELOPE_CHARS = 1000;

/** Whether `body`, sealed (base64, with a 16 byte tag), still fits into one message. */
function fitsMessage(body: unknown): boolean {
  const bytes = new TextEncoder().encode(JSON.stringify(body)).length;
  return Math.ceil((bytes + 16) / 3) * 4 + ENVELOPE_CHARS <= MAX_MESSAGE_CHARS;
}

/** Images stay out: widgets hold what they show, and followers have the game's asset table. */
function withoutAssets<T extends { assetFiles?: unknown }>(value: T): T {
  const copy = { ...value };
  delete copy.assetFiles;
  return copy;
}

export class TableMirrorPeer {
  private readonly opts: TableMirrorOptions;
  private readonly sealChannel: SealChannel;
  private readonly sealing: boolean;
  private hosting: boolean;
  private role: RoomRole | null = null;
  private onChange: () => void = () => {};
  private unsubscribe: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();
  private hostsRoomSince: number | null = null;
  /** Host: the table it runs, as its page last reported it. */
  private current: TabletopGameDefinition | null = null;
  private run = 0;
  private seq = 0;
  /** Host: what the receiver with this key has. */
  private sent: { key: string; table: TabletopGameDefinition } | null = null;
  /** Follower: the copy of the host's table. */
  private copy: { table: TabletopGameDefinition; run: number; seq: number } | null = null;
  /** Follower: a delta was missed, so the copy waits for a full table. */
  private behind = false;
  /** Host: id of a table found too large to send; it is not tried again. */
  private oversize: string | null = null;
  /** Counts the tables this device took over, for the page to load them. */
  adopted = 0;

  constructor(opts: TableMirrorOptions) {
    this.opts = opts;
    this.hosting = opts.isHost;
    this.sealing = opts.supported ?? isSealingSupported();
    this.sealChannel = new SealChannel(this.sealing, opts.keyPair);
    if (opts.isHost) this.run = nextHostEpoch();
  }

  /** Whether this device runs the table. */
  get isHost(): boolean {
    return this.hosting;
  }

  /** The table this device runs; `null` until its page reported it, or after starting again. */
  get table(): TabletopGameDefinition | null {
    return this.hosting ? this.current : null;
  }

  get canContinue(): boolean {
    return this.hosting || this.copy !== null;
  }

  /** Host: a backup is wanted, but this table is too large to be copied to it. */
  get tooLarge(): boolean {
    return this.hosting && Boolean(this.role?.mirrorTo) && this.oversize === this.current?.id;
  }

  get waitingSince(): number | null {
    return this.hosting ? null : this.hostsRoomSince;
  }

  get needsHello(): boolean {
    if (this.hosting) return this.role !== null && !this.hostsRoom;
    return this.hostsRoom || (this.isStandby && (this.copy === null || this.behind));
  }

  listen(onChange: () => void): void {
    this.onChange = onChange;
  }

  start(): void {
    if (this.unsubscribe) return;
    const { transport, channel } = this.opts;
    this.unsubscribe = transport.subscribe(channel, (msg) =>
      this.enqueue(() => this.receive(msg as TableMirrorMessage)),
    );
    this.enqueue(() => this.followRoom());
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.copy = null;
  }

  hello(): void {
    this.send({ kind: 'hello', from: this.opts.playerId });
  }

  /** Host: the table after a change. */
  setTable(table: TabletopGameDefinition): void {
    if (!this.hosting) return;
    this.current = table;
    this.enqueue(() => this.sendTable());
  }

  setRoomRole(role: RoomRole): void {
    // After a host change the receiver may have missed everything: send it the whole table again.
    if (this.role && this.role.hostId !== role.hostId) this.sent = null;
    this.role = role;
    this.hostsRoomSince = this.hostsRoom ? (this.hostsRoomSince ?? Date.now()) : null;
    if (!this.mayHoldCopy) this.copy = null;
    this.enqueue(() => this.followRoom());
  }

  /** This device hosts the room and its player gave up on the running table. */
  startAgain(): void {
    this.enqueue(async () => {
      if (!this.hosting && this.hostsRoom) await this.becomeHost(null, 0);
    });
  }

  /** Resolves when everything to send so far is out. */
  idle(): Promise<void> {
    return this.chain;
  }

  private get hostsRoom(): boolean {
    return this.role?.hostId === this.opts.playerId;
  }

  private get isStandby(): boolean {
    return this.role?.standbyId === this.opts.playerId;
  }

  private get mayHoldCopy(): boolean {
    return this.hostsRoom || this.isStandby;
  }

  private enqueue(job: () => Promise<void>): void {
    this.chain = this.chain.then(job, job);
  }

  private send(msg: TableMirrorMessage): void {
    this.opts.transport.publish(this.opts.channel, msg);
  }

  private async followRoom(): Promise<void> {
    if (!this.unsubscribe) return;
    if (!this.hosting && this.hostsRoom && this.copy) {
      await this.becomeHost(this.copy.table, this.copy.run);
      return;
    }
    if (this.needsHello) this.hello();
    await this.sendTable();
  }

  private async becomeHost(table: TabletopGameDefinition | null, after: number): Promise<void> {
    this.hosting = true;
    this.adopted++;
    this.current = table;
    this.copy = null;
    this.sent = null;
    this.run = nextHostEpoch(Date.now(), after);
    this.send({ kind: 'running', from: this.opts.playerId });
    this.onChange();
    await this.sendTable();
  }

  private stepDown(): void {
    this.hosting = false;
    this.current = null;
    this.sent = null;
    this.onChange();
  }

  private async sendTable(): Promise<void> {
    const to = this.role?.mirrorTo;
    const table = this.current;
    const { playerId: from, channel } = this.opts;
    if (!this.hosting || !this.sealing || !to || to.id === from || !table) return;
    if (this.oversize === table.id) return this.onChange();
    const known = this.sent?.key === to.key && this.sent.table.id === table.id ? this.sent : null;
    let content: { table: TabletopGameDefinition } | { delta: GameDelta };
    if (known) {
      const delta = diffGame(known.table, table);
      if (!delta) return;
      const fields = delta.fields && withoutAssets(delta.fields);
      content = { delta: fields ? { ...delta, fields } : delta };
    } else {
      content = { table: withoutAssets(table) };
    }
    const body: Body = { from, to: to.id, channel, run: this.run, seq: ++this.seq, ...content };
    if (!fitsMessage(body)) {
      this.oversize = table.id;
      this.sent = null;
      return this.onChange();
    }
    const box = await this.sealChannel.sealForDevice(to.key, body);
    // The choice can change while sealing.
    if (!box || this.role?.mirrorTo?.key !== to.key) return;
    this.sent = { key: to.key, table };
    this.send({ kind: 'mirror', from, to: to.id, box });
  }

  private async receive(msg: TableMirrorMessage | null | undefined): Promise<void> {
    if (!msg || msg.from === this.opts.playerId) return;
    if (msg.kind === 'hello') {
      if (!this.hosting) return;
      if (this.hostsRoom) this.send({ kind: 'running', from: this.opts.playerId });
      // It asks because it lacks something: send the whole table again.
      if (msg.from === this.role?.mirrorTo?.id) this.sent = null;
      await this.sendTable();
    } else if (msg.kind === 'running') {
      if (this.hosting && !this.hostsRoom && msg.from === this.role?.hostId) this.stepDown();
    } else if (msg.kind === 'mirror') {
      await this.receiveCopy(msg);
    }
  }

  private async receiveCopy(msg: Extract<TableMirrorMessage, { kind: 'mirror' }>): Promise<void> {
    const { playerId, channel } = this.opts;
    const from = this.role?.mirrorFrom;
    if (!from || msg.from !== from.id || msg.to !== playerId) return;
    if (!this.hosting && !this.mayHoldCopy) return;
    const body = await this.sealChannel.openFromDevice<Body>(from.key, msg.box);
    if (!body || body.from !== from.id || body.to !== playerId || body.channel !== channel) return;
    // The role can end, or this peer stop, while the box is opened.
    if (!this.unsubscribe) return;
    const { run, seq } = body;
    if (this.hosting) {
      // A later run than this device's own: another one ran the table meanwhile, and this
      // device missed it (`running` lost). What it still holds is old.
      if (run <= this.run) return;
      if (this.hostsRoom) {
        if ('table' in body) await this.becomeHost(body.table, run);
        else this.hello();
        return;
      }
      this.stepDown();
    }
    if (!this.mayHoldCopy) return;
    const held = this.copy;
    if (held && (run < held.run || (run === held.run && seq <= held.seq))) return;
    if ('table' in body) {
      this.copy = { table: body.table, run, seq };
      this.behind = false;
    } else if (held && run === held.run && seq === held.seq + 1 && !this.behind) {
      this.copy = { table: applyGameDelta(held.table, body.delta), run, seq };
    } else {
      // Ask for the whole table; the older copy still beats none if the host is gone.
      this.behind = true;
      this.hello();
    }
    if (this.hostsRoom && this.copy) await this.becomeHost(this.copy.table, this.copy.run);
  }
}
