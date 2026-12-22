/**
 * The signed line of a room [ID: MODULE-ROOM-SIGNED-LINE] (ADR-0017 §1 to §3)
 *
 * Between a protocol and its transport: signs what this page says, and passes on only what is
 * signed with a key that its sender's device vouched for (`signingKeys.ts`), in order and each
 * message once. A message with a new signing key waits for the answer and is never passed on without
 * one. Which player a device is, and what a message may do, is for the protocol to judge.
 * Without WebCrypto nothing can be proven; messages then pass as they are.
 */
import { deviceSealKeys } from './deviceSealKey';
import { isSealingSupported } from './sealChannel';
import {
  hasProof,
  openProof,
  signMessage,
  type DeviceIdentity,
  type MessageProof,
  type Signed,
} from './signCrypto';
import { KEEP_WAITING_MS, SigningKeys, isKeyTalk, type KeyTalk } from './signingKeys';

type KeyMessage = KeyTalk & { type: 'ROOM_KEYS'; roomId: string };
/** What travels in a protocol whose own messages are `T`. */
export type OnSignedLine<T extends object> = T | Signed<T> | KeyMessage;

/** Longer messages are dropped unread. */
const MAX_MESSAGE_CHARS = 100_000;

export interface SignedLineOptions<T extends object> {
  /** Name of the protocol: a message of one does not count in another. */
  scope: string;
  roomId: string;
  myId: string;
  /** This device's key pair; default the lasting one of player `myId`. */
  keyPair?: Promise<CryptoKeyPair | null>;
  send: (message: OnSignedLine<T>) => void;
  /** Messages are counted per kind. A lost one is no problem; an older one no longer counts. */
  kindOf: (message: T) => string;
  /** The same message may be sent again, with the same signature. */
  isRepeatable?: (message: T) => boolean;
  /** Whether this is the known device of that player. */
  isKnown: (id: string, seal: string) => boolean;
  /** Whether others wait for this device first (the host). */
  isUrgent?: () => boolean;
  /**
   * `proof` says which device signed it; `null` only where nothing can be proven. `isRepeat`: the
   * same as the last one of that kind from that page.
   */
  onMessage: (message: T, proof: MessageProof | null, isRepeat: boolean) => void;
  /** An app from before the signatures, or somebody who leaves theirs out. */
  onUnsigned?: (message: T) => void;
  random?: () => number;
}

const isKeyMessage = (message: object): message is KeyMessage =>
  (message as { type?: unknown }).type === 'ROOM_KEYS';

const laneOf = (kind: string, { seal, sign }: DeviceIdentity): string => `${kind}|${seal}|${sign}`;

const warn = (err: unknown) => console.warn('[Room] A signed message failed:', err);

export class SignedLine<T extends object> {
  private readonly opts: SignedLineOptions<T>;
  private readonly signs = isSealingSupported();
  private readonly keys: SigningKeys;
  private sending: Promise<void> = Promise.resolve();
  private receiving: Promise<void> = Promise.resolve();
  /** Messages sent so far, by kind. */
  private readonly sent: Record<string, number> = {};
  /** The last repeatable message sent, by kind: repeating it needs no new signature. */
  private readonly lastSent = new Map<string, { text: string; signed: Signed<T> }>();
  /** The last message taken, by kind and signing key; `text` of a repeatable one. */
  private readonly heard = new Map<string, { at: number; text: string }>();
  /** The newest message by player, device key and kind that waits for its signing key. */
  private readonly waiting = new Map<string, { message: Signed<T>; since: number }>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerAt = Infinity;
  private stopped = false;

  constructor(opts: SignedLineOptions<T>) {
    this.opts = opts;
    const { myId, roomId, scope, isKnown, isUrgent = () => false, random } = opts;
    this.keys = new SigningKeys({
      myId,
      channel: `${scope}_${roomId}`,
      keyPair: this.signs ? (opts.keyPair ?? deviceSealKeys(myId)) : Promise.resolve(null),
      isKnown,
      isUrgent,
      onDue: (inMs) => this.talkIn(inMs),
      random,
    });
  }

  get myId(): string {
    return this.opts.myId;
  }

  /** The page has entered the room: asks the others for their signing keys. */
  start(): void {
    if (this.signs) this.keys.askAll();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  publish(message: T): void {
    if (!this.signs) this.opts.send(message);
    else this.enqueue(() => this.sign(message));
  }

  receive(message: OnSignedLine<T>): void {
    if (typeof message !== 'object' || message === null || this.stopped) return;
    if (this.signs) this.receiving = this.receiving.then(() => this.check(message)).catch(warn);
    else if (!isKeyMessage(message)) this.opts.onMessage(message, null, false);
  }

  /** Resolves when everything published or received so far is out or judged. */
  async idle(): Promise<void> {
    await this.receiving;
    await this.sending;
  }

  /** In order: an answer names the counters of everything that went out before it. */
  private enqueue(make: () => Promise<OnSignedLine<T> | null>): void {
    this.sending = this.sending
      .then(make)
      .then((message) => {
        if (message) this.opts.send(message);
      })
      .catch(warn);
  }

  private talkIn(ms: number): void {
    const at = Date.now() + ms;
    if (this.stopped || (this.timer && this.timerAt <= at)) return;
    if (this.timer) clearTimeout(this.timer);
    this.timerAt = at;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.enqueue(async () => {
        const talk = await this.keys.talk({ ...this.sent }, Date.now());
        return talk && { type: 'ROOM_KEYS', roomId: this.opts.roomId, ...talk };
      });
    }, ms);
  }

  private textOf(message: T): string {
    return this.opts.isRepeatable?.(message) ? JSON.stringify(message) : '';
  }

  private async sign(message: T): Promise<Signed<T> | null> {
    const kind = this.opts.kindOf(message);
    const text = this.textOf(message);
    const last = this.lastSent.get(kind);
    if (text && last?.text === text) return last.signed;
    const signer = await this.keys.signer;
    if (!signer) return null;
    const at = (this.sent[kind] ?? 0) + 1;
    this.sent[kind] = at;
    const sender = { by: this.opts.myId, ...signer.identity, at };
    const signed = await signMessage<T>(this.opts.scope, message, signer.privateKey, sender);
    if (text) this.lastSent.set(kind, { text, signed });
    return signed;
  }

  private async check(message: OnSignedLine<T>): Promise<void> {
    if (JSON.stringify(message).length > MAX_MESSAGE_CHARS) return;
    if (isKeyMessage(message)) return this.checkKeys(message);
    if (!hasProof(message)) return this.opts.onUnsigned?.(message);
    const signed = message as Signed<T>;
    // Only claimed so far, and maybe not even complete.
    const claimed = (signed.proof ?? {}) as MessageProof;
    const kind = this.opts.kindOf(signed);
    const last = this.heard.get(laneOf(kind, claimed));
    // A state is repeated all the time: nothing new to check.
    if (last?.text && this.textOf(signed) === last.text) return this.pass(signed, true);
    if (claimed.at <= (last?.at ?? 0)) return;
    if (claimed.sign === (await this.keys.signer)?.identity.sign) return;
    const proof = await openProof(this.opts.scope, message);
    if (!proof) return;
    if (this.keys.isVouched(proof.by, proof)) return this.take(signed);
    const now = Date.now();
    this.forgetWaiting(now);
    if (this.keys.want(proof.by, proof.seal, now))
      this.waiting.set(`${proof.by}|${proof.seal}|${kind}`, { message: signed, since: now });
  }

  private async checkKeys(message: KeyMessage): Promise<void> {
    if (!isKeyTalk(message)) return;
    const now = Date.now();
    this.keys.heardQuestion(message, now);
    for (const { id, identity, last } of await this.keys.accept(message, now)) {
      // What this page signed counts from its last message on, which the host repeats.
      for (const [kind, at] of Object.entries(last))
        this.heard.set(laneOf(kind, identity), { at: at - 1, text: '' });
      for (const [place, { message: kept }] of [...this.waiting]) {
        const { by, seal, sign, at } = kept.proof;
        if (by !== id || seal !== identity.seal) continue;
        this.waiting.delete(place);
        const lane = laneOf(this.opts.kindOf(kept), identity);
        if (sign === identity.sign && at > (this.heard.get(lane)?.at ?? 0)) this.take(kept);
      }
    }
  }

  private forgetWaiting(now: number): void {
    for (const [place, { since }] of this.waiting)
      if (now - since >= KEEP_WAITING_MS) this.waiting.delete(place);
  }

  private take(message: Signed<T>): void {
    const lane = laneOf(this.opts.kindOf(message), message.proof);
    this.heard.set(lane, { at: message.proof.at, text: this.textOf(message) });
    this.pass(message, false);
  }

  private pass(message: Signed<T>, isRepeat: boolean): void {
    if (this.stopped) return;
    const { proof, ...content } = message;
    this.opts.onMessage(content as unknown as T, proof, isRepeat);
  }
}
