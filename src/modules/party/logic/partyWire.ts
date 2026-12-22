/**
 * The signed line of a party room [ID: LOGIC-PARTY-WIRE] (ADR-0017)
 *
 * Between the party manager and its transport: signs what this device says, and passes on only what
 * the device known as the sender has signed, in order. Everything else ends here:
 * - unsigned: an app from before the signatures (`onOldApp`), never applied;
 * - signed with a key that no device key has vouched for: it waits for that device's answer
 *   (`signingKeys.ts`), and is never applied without one;
 * - signed by a device that is not known as this player (`onForeign`): a person decides.
 * Without WebCrypto nothing can be proven; messages then pass as they are.
 */
import {
  SigningKeys,
  deviceSealKeys,
  hasProof,
  isSealingSupported,
  openProof,
  signMessage,
  type DeviceIdentity,
  type KeyAnswer,
  type KeyQuestion,
  type MessageProof,
  type Signed,
} from '../../room-game/sealed';
import { partyDeviceKeys } from './partyDeviceKeys';
import type { PartyPresenceMessage, PartyRoomState } from './universalPartyManager';

type KeyMessage =
  | (KeyQuestion & { type: 'PARTY_KEY_ASK'; roomId: string })
  | (KeyAnswer & { type: 'PARTY_KEY_PROOF'; roomId: string });
type Content = PartyPresenceMessage | PartyRoomState;
export type PartyMessage = Content | Signed<Content> | KeyMessage;

const SCOPE = 'party';
/** Messages that wait for an answer, one per kind and signing key; the oldest go first. */
const MAX_WAITING = 200;

export interface PartyWireOptions {
  roomId: string;
  myId: string;
  send: (message: PartyMessage) => void;
  /**
   * A message by player `by`; `null` only where nothing can be proven. `isRepeat`: the same as that
   * device's last one.
   */
  onMessage: (message: Content, by: string | null, isRepeat: boolean) => void;
  /** Another device, which proved its key, says it is player `id`. */
  onForeign: (id: string, name: string | undefined) => void;
  /** Another device uses this device's own player id. */
  onOwnId: (seal: string) => void;
  /** An unsigned message of a player who never signed one here. */
  onOldApp: (id: string, name: string) => void;
  /** A device or a second key was met. */
  onNews: () => void;
}

const kindOf = (message: Content): string => message.type ?? 'STATE';

const isKeyMessage = (message: PartyMessage): message is KeyMessage =>
  message.type === 'PARTY_KEY_ASK' || message.type === 'PARTY_KEY_PROOF';

export class PartyWire {
  private readonly opts: PartyWireOptions;
  private readonly signs = isSealingSupported();
  private readonly keys: SigningKeys;
  private sending: Promise<void> = Promise.resolve();
  private receiving: Promise<void> = Promise.resolve();
  /** Messages sent so far, by kind. */
  private readonly sent: Record<string, number> = {};
  /** The last state sent, so that repeating it needs no new signature. */
  private lastState: { text: string; signed: Signed<Content> } | null = null;
  /** The last message taken, by kind and signing key; the text of a state. */
  private readonly heard = new Map<string, { at: number; text: string }>();
  private readonly waiting = new Map<string, Signed<Content>>();
  /** Players who signed something here. */
  private readonly signers = new Set<string>();

  constructor(opts: PartyWireOptions) {
    this.opts = opts;
    const { myId, roomId } = opts;
    const keyPair = this.signs ? deviceSealKeys(myId) : Promise.resolve(null);
    this.keys = new SigningKeys(myId, `party_${roomId}`, keyPair);
  }

  get myId(): string {
    return this.opts.myId;
  }

  /** Whether a device proved here that it signs as player `id`. */
  hasSigned(id: string): boolean {
    return this.signers.has(id);
  }

  publish(message: Content): void {
    if (!this.signs) this.opts.send(message);
    else this.send(() => this.sign(message));
  }

  receive(message: PartyMessage): void {
    if (this.signs) this.receiving = this.receiving.then(() => this.check(message)).catch(warn);
    else if (!isKeyMessage(message)) this.opts.onMessage(message, null, false);
  }

  /** Resolves when everything published so far is out. */
  idle(): Promise<void> {
    return this.sending;
  }

  /** In order: an answer names the counters of everything that went out before it. */
  private send(make: () => Promise<PartyMessage | null>): void {
    this.sending = this.sending
      .then(make)
      .then((message) => {
        if (message) this.opts.send(message);
      })
      .catch(warn);
  }

  private async sign(message: Content): Promise<Signed<Content> | null> {
    const kind = kindOf(message);
    const text = message.type === undefined ? JSON.stringify(message) : '';
    if (text && this.lastState?.text === text) return this.lastState.signed;
    const signer = await this.keys.signer;
    if (!signer) return null;
    const at = (this.sent[kind] ?? 0) + 1;
    this.sent[kind] = at;
    const sender = { by: this.opts.myId, ...signer.identity, at };
    const signed = await signMessage<Content>(SCOPE, message, signer.privateKey, sender);
    if (text) this.lastState = { text, signed };
    return signed;
  }

  private async check(message: PartyMessage): Promise<void> {
    const { roomId } = this.opts;
    if (message.type === 'PARTY_KEY_ASK') {
      this.send(async () => {
        const answer = await this.keys.answer(message, { ...this.sent }, Date.now());
        return answer && { type: 'PARTY_KEY_PROOF', roomId, ...answer };
      });
      return;
    }
    if (message.type === 'PARTY_KEY_PROOF') return this.takeAnswer(message);
    if (!hasProof(message)) return this.noteOldApp(message);
    const signed = message as Signed<Content>;
    const lane = laneOf(kindOf(message), signed.proof);
    const last = this.heard.get(lane);
    // The host repeats its state all the time: nothing new to check.
    if (!message.type && last?.text && JSON.stringify(message) === last.text)
      return this.deliver(signed, true);
    if (signed.proof?.at <= (last?.at ?? 0)) return;
    if (signed.proof?.sign === (await this.keys.signer)?.identity.sign) return;
    const proof = await openProof(SCOPE, message);
    if (!proof || (message.type === 'PARTY_PRESENCE' && message.player?.id !== proof.by)) return;
    if (this.keys.isVouched(proof.by, proof)) return this.take(signed);
    if (proof.at > (this.waiting.get(lane)?.proof.at ?? 0)) this.wait(lane, signed);
    const question = await this.keys.ask(proof.by, proof, Date.now());
    if (question) this.opts.send({ type: 'PARTY_KEY_ASK', roomId, ...question });
  }

  private wait(lane: string, message: Signed<Content>): void {
    this.waiting.delete(lane);
    this.waiting.set(lane, message);
    if (this.waiting.size > MAX_WAITING)
      this.waiting.delete(this.waiting.keys().next().value as string);
  }

  /** A device key vouched for a signing key: what it signed counts from its last message on. */
  private async takeAnswer(answer: KeyAnswer): Promise<void> {
    const vouched = await this.keys.accept(answer);
    if (!vouched) return;
    for (const [kind, at] of Object.entries(vouched.last))
      this.heard.set(laneOf(kind, vouched.identity), { at: at - 1, text: '' });
    for (const [lane, message] of [...this.waiting]) {
      const { proof } = message;
      if (proof.by !== vouched.id || !this.keys.isVouched(proof.by, proof)) continue;
      this.waiting.delete(lane);
      if (proof.at > (this.heard.get(lane)?.at ?? 0)) this.take(message);
    }
  }

  private take(message: Signed<Content>): void {
    const { at } = message.proof;
    const text = message.type ? '' : JSON.stringify(message);
    this.heard.set(laneOf(kindOf(message), message.proof), { at, text });
    this.deliver(message, false);
  }

  private deliver(message: Signed<Content>, isRepeat: boolean): void {
    const { opts } = this;
    const { proof, ...content } = message;
    if (proof.by === opts.myId) return opts.onOwnId(proof.seal);
    if (!this.isKnown(content as Content, proof)) return;
    this.signers.add(proof.by);
    opts.onMessage(content as Content, proof.by, isRepeat);
  }

  private isKnown(message: Content, { by, seal }: MessageProof): boolean {
    const { roomId, onForeign, onNews } = this.opts;
    if (partyDeviceKeys.learn(roomId, by, seal)) onNews();
    if (partyDeviceKeys.keyOf(roomId, by) === seal) return true;
    if (message.type) onForeign(by, message.player.name);
    return false;
  }

  private noteOldApp(message: Content): void {
    if (message.type !== 'PARTY_PRESENCE' || typeof message.player?.id !== 'string') return;
    const { id, name } = message.player;
    // Anybody can send this: it says nothing about a device that does sign.
    if (id !== this.opts.myId && !this.hasSigned(id)) this.opts.onOldApp(id, String(name));
  }
}

const laneOf = (kind: string, key: Partial<DeviceIdentity> | undefined): string =>
  `${kind}|${key?.seal}|${key?.sign}`;

const warn = (err: unknown) => console.warn('[Party] A signed message failed:', err);
