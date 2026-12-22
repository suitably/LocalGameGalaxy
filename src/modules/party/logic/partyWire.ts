/**
 * The signed line of a party room [ID: LOGIC-PARTY-WIRE] (ADR-0017)
 *
 * Between the party manager and its transport: signs what this device says, and passes on only what
 * the device known as the sender has signed, once and in order. Everything else ends here:
 * - unsigned: an app from before the signatures (`onOldApp`), never applied;
 * - signed by a device that is not known as this player (`onForeign`): a person decides;
 * - a known device with a signing key it has not vouched for: it is asked for a box made with its
 *   device key (`asks` in the own ping, answered with `PARTY_KEY_PROOF`).
 * Without WebCrypto nothing can be proven; messages then pass as they are.
 */
import {
  DeviceSeals,
  SealChannel,
  deviceSealKeys,
  deviceSigner,
  hasProof,
  isSealingSupported,
  nextCount,
  openProof,
  signMessage,
  type MessageProof,
  type SealedBox,
  type Signed,
} from '../../room-game/sealed';
import { sessionStorageSafe, STORAGE_KEYS } from '../../../lib/storage';
import { partyDeviceKeys } from './partyDeviceKeys';
import type { PartyPresenceMessage, PartyRoomState } from './universalPartyManager';

/** Vouches for the sender's signing key to one device (`partyDeviceKeys.proveSigning`). */
export interface PartyKeyProof {
  type: 'PARTY_KEY_PROOF';
  roomId: string;
  from: string;
  to: string;
  box: SealedBox;
}

type Content = PartyPresenceMessage | PartyRoomState;
export type PartyMessage = Content | Signed<Content> | PartyKeyProof;

const SCOPE = 'party';
const PROOF_KIND = 'signing-key';
/** Shortest gap between two boxes for the same device. */
const ANSWER_GAP_MS = 2000;
/** Ids in one ping; an invented one costs the others nothing. */
const MAX_ASKS = 20;

export interface PartyWireOptions {
  roomId: string;
  myId: string;
  send: (message: PartyMessage) => void;
  /** A message by player `by`; `null` only where nothing can be proven. */
  onMessage: (message: Content, by: string | null) => void;
  /** Another device, by its key, says it is player `id`. */
  onForeign: (id: string, name: string | undefined) => void;
  /** Another device uses this device's own player id. */
  onOwnId: (seal: string) => void;
  /** An unsigned message of a player who never signed one here. */
  onOldApp: (id: string, name: string) => void;
  /** A device or a second key was met. */
  onNews: () => void;
  /** Somebody has to vouch for a signing key: ping soon. */
  onAsk: () => void;
}

export class PartyWire {
  private readonly opts: PartyWireOptions;
  private readonly signs = isSealingSupported();
  private readonly seals: DeviceSeals;
  private sending: Promise<void> = Promise.resolve();
  private receiving: Promise<void> = Promise.resolve();
  /** The last state sent, so that repeating it needs no new signature. */
  private lastState: { text: string; signed: Signed<Content> } | null = null;
  /** The highest counter by message kind and signing key. */
  private readonly heard = new Map<string, number>();
  private readonly unproven = new Set<string>();
  private readonly answeredAt = new Map<string, number>();

  constructor(opts: PartyWireOptions) {
    this.opts = opts;
    this.seals = new DeviceSeals({
      seals: new SealChannel(this.signs, this.signs ? deviceSealKeys(opts.myId) : undefined),
      myId: opts.myId,
      channel: `party_${opts.roomId}`,
    });
  }

  get myId(): string {
    return this.opts.myId;
  }

  /** Whose signing key this device cannot check yet, for the next ping. */
  get asks(): string[] | undefined {
    return this.unproven.size > 0 ? [...this.unproven].slice(0, MAX_ASKS) : undefined;
  }

  publish(message: Content): void {
    if (!this.signs) {
      this.opts.send(message);
      return;
    }
    this.sending = this.sending.then(() => this.sign(message)).catch(warn);
  }

  receive(message: PartyMessage): void {
    if (!this.signs) {
      if (message.type !== 'PARTY_KEY_PROOF') this.opts.onMessage(message, null);
      return;
    }
    this.receiving = this.receiving.then(() => this.check(message)).catch(warn);
  }

  /** Resolves when everything published so far is out. */
  idle(): Promise<void> {
    return this.sending;
  }

  private async sign(message: Content): Promise<void> {
    const isState = message.type === undefined;
    const text = isState ? JSON.stringify(message) : '';
    if (isState && this.lastState?.text === text) {
      this.opts.send(this.lastState.signed);
      return;
    }
    const { myId } = this.opts;
    const signer = await deviceSigner(myId);
    if (!signer) return;
    const sender = { by: myId, ...signer.identity, at: nextSignCount() };
    const signed = await signMessage<Content>(SCOPE, message, signer.privateKey, sender);
    if (isState) this.lastState = { text, signed };
    this.opts.send(signed);
  }

  private async check(message: PartyMessage): Promise<void> {
    if (message.type === 'PARTY_KEY_PROOF') return this.takeProof(message);
    if (!hasProof(message)) return this.noteOldApp(message);
    const claimed = (message as Signed<Content>).proof;
    const lane = `${message.type ?? 'STATE'}|${claimed?.sign}`;
    // A repeated state, or this device's own echo: no signature to check again.
    if (claimed?.at <= (this.heard.get(lane) ?? -1)) return;
    if (claimed?.by === this.opts.myId && claimed.sign === (await this.ownSign())) return;
    const proof = await openProof(SCOPE, message);
    if (!proof) return;
    if (message.type === 'PARTY_PRESENCE' && message.player?.id !== proof.by) return;
    if (proof.by === this.opts.myId) return this.opts.onOwnId(proof.seal);
    if (!this.isKnownSender(message, proof)) return;
    this.heard.set(lane, proof.at);
    const content: Partial<Signed<Content>> = { ...message };
    delete content.proof;
    this.opts.onMessage(content as Content, proof.by);
  }

  private isKnownSender(message: Content, proof: MessageProof): boolean {
    const { roomId, onForeign, onNews, onAsk } = this.opts;
    const { by } = proof;
    const { sender, news } = partyDeviceKeys.meet(roomId, by, proof);
    if (news) onNews();
    if (sender === 'foreign') {
      if (message.type) onForeign(by, message.player.name);
      return false;
    }
    // Also before its own signing key is known here: the box is only for its device key.
    if (message.type && message.asks?.includes(this.opts.myId)) void this.answer(by).catch(warn);
    if (sender === 'known') {
      this.unproven.delete(by);
      return true;
    }
    if (!this.unproven.has(by)) {
      this.unproven.add(by);
      onAsk();
    }
    return false;
  }

  /** Vouches for this device's signing key to the device known as player `to`. */
  private async answer(to: string): Promise<void> {
    const { myId, roomId } = this.opts;
    const now = Date.now();
    if (now - (this.answeredAt.get(to) ?? 0) < ANSWER_GAP_MS) return;
    this.answeredAt.set(to, now);
    const sign = await this.ownSign();
    const key = partyDeviceKeys.keyOf(roomId, to);
    const box = await this.seals.seal(PROOF_KIND, to, { sign, at: now }, key);
    if (box) this.opts.send({ type: 'PARTY_KEY_PROOF', roomId, from: myId, to, box });
  }

  private async takeProof({ from, to, box }: PartyKeyProof): Promise<void> {
    const { myId, roomId } = this.opts;
    if (to !== myId || from === myId) return;
    const key = partyDeviceKeys.keyOf(roomId, from);
    const body = await this.seals.open<{ sign: unknown; at: unknown }>(PROOF_KIND, from, box, key);
    if (body && partyDeviceKeys.proveSigning(roomId, from, body)) this.unproven.delete(from);
  }

  private noteOldApp(message: Content): void {
    if (message.type !== 'PARTY_PRESENCE' || typeof message.player?.id !== 'string') return;
    const { id, name } = message.player;
    // Anybody can send this: it says nothing about a device that does sign.
    if (id === this.opts.myId || partyDeviceKeys.signs(this.opts.roomId, id)) return;
    this.opts.onOldApp(id, String(name));
  }

  private async ownSign(): Promise<string | undefined> {
    return (await deviceSigner(this.opts.myId))?.identity.sign;
  }
}

/** Kept over a reload: the others take nothing below the last one, also after a clock change. */
function nextSignCount(): number {
  const last = Number(sessionStorageSafe.get(STORAGE_KEYS.PARTY_SIGN_COUNT)) || 0;
  const next = nextCount(last, Date.now());
  sessionStorageSafe.set(STORAGE_KEYS.PARTY_SIGN_COUNT, String(next));
  return next;
}

const warn = (err: unknown) => console.warn('[Party] A signed message failed:', err);
