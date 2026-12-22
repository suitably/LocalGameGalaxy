/**
 * Messages between two known devices of a room [ID: MODULE-ROOM-DEVICE-SEALS]
 *
 * Whoever sends a message only claims to be a player. What proves it is the box: it is sealed with
 * the key two devices share (ECDH of their lasting keys, AES-GCM), so only the device whose public
 * key this one knows for that player can have made it, and only that device can open the answer.
 *
 * Which key belongs to a player is the party's word (`setKnownKeys`, from
 * `modules/party/logic/partyDeviceKeys.ts`). Without a party this keeps the first key it hears.
 *
 * The key is the same in every game, for every kind of message and in both directions, so what a
 * box is for stands inside it: an old, returned or foreign box must not pass for another one.
 */
import type { SealChannel } from './sealChannel';
import type { SealedBox } from './sealCrypto';
import { isPackedPublicKey } from './sealCrypto';

interface Envelope<T> {
  kind: string;
  from: string;
  to: string;
  channel: string;
  body: T;
}

interface Options {
  seals: SealChannel;
  myId: string;
  channel: string;
  /** Tells the party about a key a device announced; the party decides whether it counts. */
  onKey?: (id: string, key: string) => void;
}

/** An app that waits for the game asks every 2 s: after this silence it has left. */
export const OLD_APP_GONE_MS = 30_000;

export class DeviceSeals {
  private readonly opts: Options;
  private keys = new Map<string, string>();
  private fromParty = false;
  /**
   * When a player's app last announced a key in the old form: it cannot open boxes, nor make them.
   */
  private readonly oldApps = new Map<string, number>();

  constructor(opts: Options) {
    this.opts = opts;
  }

  get myId(): string {
    return this.opts.myId;
  }

  /** The party's keys by player id; from now on only the party adds or changes one. */
  setKnownKeys(keys: Readonly<Record<string, string>>): void {
    this.keys = new Map(Object.entries(keys));
    this.fromParty = true;
  }

  /** A device announced `key` for player `id`. */
  heard(id: string, key: unknown): void {
    if (typeof key === 'object' && key !== null) this.oldApps.set(id, Date.now());
    if (id === this.opts.myId || !isPackedPublicKey(key)) return;
    this.oldApps.delete(id);
    if (this.keys.get(id) === key) return;
    if (!this.fromParty && !this.keys.has(id)) this.keys.set(id, key);
    this.opts.onKey?.(id, key);
  }

  get hearsOldApp(): boolean {
    const since = Date.now() - OLD_APP_GONE_MS;
    return [...this.oldApps.values()].some((at) => at > since);
  }

  keyOf(id: string): string | undefined {
    return this.keys.get(id);
  }

  /** Every known player but this device's own. */
  others(): string[] {
    return [...this.keys.keys()].filter((id) => id !== this.opts.myId);
  }

  /** `body` for the known device of player `to` (or for `key`); `undefined` without its key. */
  async seal(
    kind: string,
    to: string,
    body: unknown,
    key = this.keys.get(to),
  ): Promise<SealedBox | undefined> {
    if (!key) return undefined;
    const { myId: from, channel, seals } = this.opts;
    return seals.sealForDevice(key, { kind, from, to, channel, body } satisfies Envelope<unknown>);
  }

  /** What the known device of player `from` (or the one with `key`) sealed for this one, or `null`. */
  async open<T>(
    kind: string,
    from: string,
    box: SealedBox | undefined,
    key = this.keys.get(from),
  ): Promise<T | null> {
    if (!key || !box) return null;
    const { myId, channel, seals } = this.opts;
    const sealed = await seals.openFromDevice<Envelope<T>>(key, box);
    if (!sealed || sealed.kind !== kind || sealed.from !== from) return null;
    return sealed.to === myId && sealed.channel === channel ? sealed.body : null;
  }
}
