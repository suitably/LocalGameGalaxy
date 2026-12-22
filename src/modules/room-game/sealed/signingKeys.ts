/**
 * Whose signing key is whose, for as long as this page is open [ID: MODULE-ROOM-SIGNING-KEYS]
 * (ADR-0017 §1)
 *
 * Each page signs with a new key. Anyone can put a player's public device key next to their own
 * signing key, so another device's signing key counts only once its device key has vouched for it:
 * this page asks that device with a random value which key it uses, and the answer is a box only
 * that device can make. It holds the random value, so a recording or a device that is gone cannot
 * pass; and the last counters, so nothing recorded before counts.
 *
 * Questions and answers are collected and go out at most every few seconds, whatever others claim.
 * What a device key itself is worth (which player, trust on first use) is the party's word.
 */
import { randomBytes } from '../../../lib/secureRandom';
import { toBase64Url } from '../../sync';
import { DeviceSeals } from './deviceSeals';
import { SealChannel } from './sealChannel';
import { isPackedPublicKey, packPublicKey, type SealedBox } from './sealCrypto';
import { generateSignKeyPair, type DeviceIdentity } from './signCrypto';

/** Asks devices which signing key their open page uses. */
interface KeyQuestion {
  nonce: string;
  /** The player ids that shall answer; everybody without it. */
  to?: readonly string[];
}

/** The answer to one question, for the device that asked it. */
interface KeyBox {
  to: string;
  nonce: string;
  box: SealedBox;
}

/** A question, answers, or both. Unsigned: `from` and `seal` are proven by the boxes. */
export interface KeyTalk {
  from: string;
  /** The sender's public device key. */
  seal: string;
  ask?: KeyQuestion;
  boxes?: readonly KeyBox[];
}

/** The last counter by kind of message. */
export type Counters = Readonly<Record<string, number>>;

interface VouchedKey {
  id: string;
  identity: DeviceIdentity;
  last: Counters;
}

interface Signer {
  privateKey: CryptoKey;
  identity: DeviceIdentity;
}

interface SigningKeysOptions {
  /** This device's key pair as player `myId`. */
  keyPair: Promise<CryptoKeyPair | null>;
  myId: string;
  /** What the answers are for. */
  channel: string;
  /** Whether this is the known device of that player. Others share a few places. */
  isKnown: (id: string, seal: string) => boolean;
  /** Something is to be asked or answered: `talk` wants to be called in so many milliseconds. */
  onDue: (inMs: number) => void;
  /** Whether others wait for this device first (the host): it answers without a random delay. */
  isUrgent: () => boolean;
  random?: () => number;
}

const BOX_KIND = 'signing-key';
const NONCE_BYTES = 12;
/** Shortest gap between two questions; it doubles while they bring no new key. */
const ASK_EVERY_MS = 2000;
/** The gap after an answer that brought a new key: the next newcomer need not wait. */
const ASK_ON_MS = 500;
const MAX_ASK_GAP_MS = 10_000;
const ANSWER_EVERY_MS = 1000;
/** So that a whole room does not answer at the same moment. */
const ANSWER_SPREAD_MS = 1000;
/** A question to no more players than this is answered at once: somebody waits for just them. */
const FEW_ASKED = 3;
/** An answer to an older question is not taken. */
const QUESTION_VALID_MS = 15_000;
/** How long a device that sent something is asked about, and what it sent is kept. */
export const KEEP_WAITING_MS = 30_000;
/** Unknown devices that are asked about at a time; known ones always find a place. */
const MAX_UNKNOWN_WANTED = 16;
const MAX_UNKNOWN_ANSWERED = 8;
/** Pages of one known device that are answered at a time. */
const MAX_PAGES = 4;
/** Vouched keys of unknown devices that are remembered. */
const MAX_UNKNOWN_VOUCHED = 64;
/** Far more than a room has; the rest of a longer list is not read. */
const MAX_BOXES = 100;

const keysOf = ({ seal, sign }: DeviceIdentity): string => `${seal}|${sign}`;

export class SigningKeys {
  /** What this page signs with; `null` where it has no device key. */
  readonly signer: Promise<Signer | null>;
  private readonly opts: SigningKeysOptions;
  private readonly seals: DeviceSeals;
  /** Devices to ask, by player and device key, and when they were heard last. */
  private readonly wanted = new Map<string, { id: string; seal: string; at: number }>();
  private wantsAll = false;
  private questions: { nonce: string; at: number }[] = [];
  private askedAt = -Infinity;
  private askGap = ASK_EVERY_MS;
  /** Whether the last question brought a new key. */
  private learned = true;
  /** Those who asked since the last answer, by their random value. */
  private readonly askers = new Map<string, { from: string; seal: string }>();
  private answerAt = Infinity;
  private answeredAt = -Infinity;
  /** Player ids by the keys that were vouched for; a device may have several pages open. */
  private readonly vouched = new Map<string, { id: string; seal: string }>();

  constructor(opts: SigningKeysOptions) {
    this.opts = opts;
    const { keyPair, myId, channel } = opts;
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
    return this.vouched.get(keysOf(identity))?.id === id;
  }

  /** Asks everybody at once: this page has just entered, or can be heard only now. */
  askAll(): void {
    this.wantsAll = true;
    this.askedAt = -Infinity;
    this.plan();
  }

  /**
   * Player `id` sent something with a signing key of this device that nobody vouched for. False if
   * there is no place for another unknown device.
   */
  want(id: string, seal: string, now: number): boolean {
    const key = `${id}|${seal}`;
    this.forgetWanted(now);
    if (!this.wanted.has(key) && !this.opts.isKnown(id, seal)) {
      const unknown = [...this.wanted.values()].filter((w) => !this.opts.isKnown(w.id, w.seal));
      if (unknown.length >= MAX_UNKNOWN_WANTED) return false;
    }
    this.wanted.set(key, { id, seal, at: now });
    this.plan();
    return true;
  }

  /** Another page asks; the answer goes out with the next `talk`. */
  heardQuestion({ from, seal, ask }: KeyTalk, now: number): void {
    const { myId, isKnown, isUrgent, random = Math.random } = this.opts;
    if (!ask || typeof ask.nonce !== 'string' || ask.nonce.length > 4 * NONCE_BYTES) return;
    // This page's own question, heard back.
    if (this.questions.some((q) => q.nonce === ask.nonce)) return;
    if (Array.isArray(ask.to) ? !ask.to.includes(myId) : ask.to !== undefined) return;
    const places = isKnown(from, seal)
      ? { taken: [...this.askers.values()].filter((a) => a.seal === seal), max: MAX_PAGES }
      : {
          taken: [...this.askers.values()].filter((a) => !isKnown(a.from, a.seal)),
          max: MAX_UNKNOWN_ANSWERED,
        };
    if (this.askers.has(ask.nonce) || places.taken.length >= places.max) return;
    this.askers.set(ask.nonce, { from, seal });
    const isForFew = Array.isArray(ask.to) && ask.to.length <= FEW_ASKED;
    const delay = isUrgent() || isForFew ? 0 : random() * ANSWER_SPREAD_MS;
    this.answerAt = Math.min(
      this.answerAt,
      Math.max(now + delay, this.answeredAt + ANSWER_EVERY_MS),
    );
    this.plan();
  }

  /** What is due now, with the counters of everything sent so far; `null` if nothing is. */
  async talk(last: Counters, now: number): Promise<KeyTalk | null> {
    const signer = await this.signer;
    if (!signer) return null;
    const answers = now >= this.answerAt ? [...this.askers] : [];
    if (answers.length > 0) {
      this.askers.clear();
      this.answerAt = Infinity;
      this.answeredAt = now;
    }
    const ask = this.nextQuestion(now);
    const body = { sign: signer.identity.sign, last };
    const boxes: KeyBox[] = [];
    for (const [nonce, { from, seal }] of answers) {
      const box = await this.seals.seal(BOX_KIND, from, { ...body, nonce }, seal);
      if (box) boxes.push({ to: from, nonce, box });
    }
    this.plan();
    if (!ask && boxes.length === 0) return null;
    return {
      from: this.opts.myId,
      seal: signer.identity.seal,
      ...(ask ? { ask } : {}),
      ...(boxes.length > 0 ? { boxes } : {}),
    };
  }

  /** What a device vouches for in answer to this page's questions. */
  async accept({ from, seal, boxes }: KeyTalk, now: number): Promise<VouchedKey[]> {
    if (!Array.isArray(boxes)) return [];
    const news: VouchedKey[] = [];
    this.questions = this.questions.filter((q) => now - q.at < QUESTION_VALID_MS);
    for (const entry of (boxes as Partial<KeyBox>[]).slice(0, MAX_BOXES)) {
      if (entry?.to !== this.opts.myId || !entry.box) continue;
      if (!this.questions.some((q) => q.nonce === entry.nonce)) continue;
      const body = await this.seals.open<Record<string, unknown>>(BOX_KIND, from, entry.box, seal);
      if (body?.nonce !== entry.nonce || !isPackedPublicKey(body?.sign)) continue;
      const identity = { seal, sign: body.sign };
      this.wanted.delete(`${from}|${seal}`);
      if (this.isVouched(from, identity)) continue;
      this.remember(from, identity);
      this.learned = true;
      this.askGap = ASK_ON_MS;
      news.push({ id: from, identity, last: countersOf(body.last) });
    }
    return news;
  }

  private remember(id: string, identity: DeviceIdentity): void {
    const { isKnown } = this.opts;
    this.vouched.set(keysOf(identity), { id, seal: identity.seal });
    const unknown = [...this.vouched].filter(([, v]) => !isKnown(v.id, v.seal));
    if (unknown.length > MAX_UNKNOWN_VOUCHED) this.vouched.delete(unknown[0][0]);
  }

  private nextQuestion(now: number): KeyQuestion | undefined {
    this.forgetWanted(now);
    if (!this.hasQuestion || now < this.askedAt + this.askGap) return undefined;
    const to = [...new Set([...this.wanted.values()].map((w) => w.id))];
    const question = {
      nonce: toBase64Url(randomBytes(NONCE_BYTES)),
      ...(this.wantsAll ? {} : { to }),
    };
    this.wantsAll = false;
    this.askGap = this.learned ? ASK_EVERY_MS : Math.min(2 * this.askGap, MAX_ASK_GAP_MS);
    this.learned = false;
    this.askedAt = now;
    this.questions.push({ nonce: question.nonce, at: now });
    return question;
  }

  private get hasQuestion(): boolean {
    return this.wantsAll || this.wanted.size > 0;
  }

  private forgetWanted(now: number): void {
    for (const [key, { at }] of this.wanted)
      if (now - at >= KEEP_WAITING_MS) this.wanted.delete(key);
  }

  private plan(): void {
    const askAt = this.hasQuestion ? this.askedAt + this.askGap : Infinity;
    const due = Math.min(askAt, this.answerAt);
    if (due < Infinity) this.opts.onDue(Math.max(0, due - Date.now()));
  }
}

export const isKeyTalk = (value: unknown): value is KeyTalk => {
  const { from, seal } = (value ?? {}) as Partial<KeyTalk>;
  return typeof from === 'string' && from.length > 0 && isPackedPublicKey(seal);
};

const countersOf = (value: unknown): Counters =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter((entry): entry is [string, number] =>
      Number.isSafeInteger(entry[1]),
    ),
  );
