/**
 * Whose signing key is whose, for as long as this page is open [ID: MODULE-ROOM-SIGNING-KEYS]
 * (ADR-0017 §1)
 *
 * Each page signs with a new key. Anyone can put a player's public device key next to their own
 * signing key, so another device's signing key counts only once its device key has vouched for it:
 * this page asks with a random value, and the answer is a box only that device can make. It holds
 * the random value, so a recording or a device that is gone cannot pass; and the last counters, so
 * nothing recorded before counts.
 *
 * What a device key itself is worth (which player, trust on first use) is the party's word.
 */
import { randomBytes } from '../../../lib/secureRandom';
import { toBase64Url } from '../../sync';
import { DeviceSeals } from './deviceSeals';
import { SealChannel } from './sealChannel';
import { isPackedPublicKey, packPublicKey, type SealedBox } from './sealCrypto';
import { generateSignKeyPair, type DeviceIdentity } from './signCrypto';

/** Asks player `to`'s device whether `sign` is the signing key of its open page. */
export interface KeyQuestion {
  from: string;
  to: string;
  sign: string;
  /** The asking device's public key; the answer is a box for it. */
  seal: string;
  nonce: string;
}

export interface KeyAnswer {
  from: string;
  to: string;
  nonce: string;
  box: SealedBox;
}

/** The last counter by kind of message. */
export type Counters = Readonly<Record<string, number>>;

export interface VouchedKey {
  id: string;
  identity: DeviceIdentity;
  last: Counters;
}

interface Signer {
  privateKey: CryptoKey;
  identity: DeviceIdentity;
}

interface Asked {
  id: string;
  identity: DeviceIdentity;
  nonce: string;
  at: number;
}

const BOX_KIND = 'signing-key';
const NONCE_BYTES = 12;
/** Shortest gap between two questions about the same device, and two answers to the same question. */
const REPEAT_AFTER_MS = 2000;
/** Open questions, and noted answers; invented players push out the oldest. */
const MAX_NOTED = 200;

function note<V>(map: Map<string, V>, key: string, value: V): void {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_NOTED) map.delete(map.keys().next().value as string);
}

export class SigningKeys {
  /** What this page signs with; `null` where it has no device key. */
  readonly signer: Promise<Signer | null>;
  private readonly myId: string;
  private readonly seals: DeviceSeals;
  private readonly asked = new Map<string, Asked>();
  private readonly answeredAt = new Map<string, number>();
  /** Player ids by the keys that were vouched for; a device may have several pages open. */
  private readonly vouched = new Map<string, string>();

  /** `keyPair`: this device's key pair as player `myId`; `channel`: what the answers are for. */
  constructor(myId: string, channel: string, keyPair: Promise<CryptoKeyPair | null>) {
    this.myId = myId;
    this.seals = new DeviceSeals({ seals: new SealChannel(true, keyPair), myId, channel });
    this.signer = keyPair.then(async (device) => {
      if (!device) return null;
      const { privateKey, publicKey } = await generateSignKeyPair();
      const seal = await packPublicKey(device.publicKey);
      return { privateKey, identity: { seal, sign: await packPublicKey(publicKey) } };
    });
  }

  /** Whether this device key has vouched for this signing key as player `id`'s. */
  isVouched(id: string, identity: DeviceIdentity): boolean {
    return this.vouched.get(keysOf(identity)) === id;
  }

  /** The question to send about these keys of player `id`; `null` right after the last. */
  async ask(id: string, identity: DeviceIdentity, now: number): Promise<KeyQuestion | null> {
    const key = `${id}|${keysOf(identity)}`;
    const open = this.asked.get(key);
    if (open && now - open.at < REPEAT_AFTER_MS) return null;
    const nonce = open?.nonce ?? toBase64Url(randomBytes(NONCE_BYTES));
    note(this.asked, key, { id, identity, nonce, at: now });
    const signer = await this.signer;
    if (!signer) return null;
    return { from: this.myId, to: id, sign: identity.sign, seal: signer.identity.seal, nonce };
  }

  /** This device's answer; `last`: the counters of what it sent so far. */
  async answer(question: KeyQuestion, last: Counters, now: number): Promise<KeyAnswer | null> {
    const { from, to, sign, seal, nonce } = question;
    if (to !== this.myId || typeof nonce !== 'string' || !isPackedPublicKey(seal)) return null;
    if (sign !== (await this.signer)?.identity.sign) return null;
    const key = `${seal}|${nonce}`;
    if (now - (this.answeredAt.get(key) ?? -REPEAT_AFTER_MS) < REPEAT_AFTER_MS) return null;
    note(this.answeredAt, key, now);
    const box = await this.seals.seal(BOX_KIND, from, { nonce, sign, last }, seal);
    return box ? { from: this.myId, to: from, nonce, box } : null;
  }

  /** What the asked device vouches for, once per question; `null` for anything else. */
  async accept({ from, to, nonce, box }: KeyAnswer): Promise<VouchedKey | null> {
    if (to !== this.myId) return null;
    const open = [...this.asked].find(([, q]) => q.id === from && q.nonce === nonce);
    if (!open) return null;
    const [key, { identity }] = open;
    const body = await this.seals.open<Record<string, unknown>>(BOX_KIND, from, box, identity.seal);
    if (body?.nonce !== nonce || body.sign !== identity.sign) return null;
    // A second copy of the answer, checked at the same time.
    if (!this.asked.delete(key)) return null;
    note(this.vouched, keysOf(identity), from);
    return { id: from, identity, last: countersOf(body.last) };
  }
}

const keysOf = ({ seal, sign }: DeviceIdentity): string => `${seal}|${sign}`;

const countersOf = (value: unknown): Counters =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter((entry): entry is [string, number] =>
      Number.isSafeInteger(entry[1]),
    ),
  );
