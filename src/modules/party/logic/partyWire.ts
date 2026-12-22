/**
 * The signed line of a party room [ID: LOGIC-PARTY-WIRE] (ADR-0017)
 *
 * Passes on only what the device known as the sender has signed (`signedLine.ts`). Everything else
 * ends here:
 * - unsigned: an app from before the signatures (`onOldApp`), never applied;
 * - signed by a device that is not known as this player (`onForeign`): a person decides.
 */
import {
  SignedLine,
  devicePublicKey,
  type MessageProof,
  type OnSignedLine,
} from '../../room-game/sealed';
import { partyDeviceKeys } from './partyDeviceKeys';
import type { Speaker } from './hostWatch';
import type { PartyPresenceMessage, PartyRoomState } from './universalPartyManager';

type Content = PartyPresenceMessage | PartyRoomState;
export type PartyMessage = OnSignedLine<Content>;

export interface PartyWireOptions {
  roomId: string;
  myId: string;
  send: (message: PartyMessage) => void;
  /** This device hosts: the others wait for its answers. */
  isHost: () => boolean;
  /**
   * A message of a player's page, also of another page of this device; `null` only where nothing can
   * be proven. `isRepeat`: the same as that page's last one.
   */
  onMessage: (message: Content, from: Speaker | null, isRepeat: boolean) => void;
  /** Another device, which proved its key, says it is player `from.by`. */
  onForeign: (from: Speaker, name: string) => void;
  /** Another device uses this device's own player id. */
  onOwnId: (seal: string) => void;
  /** An unsigned message of a player who never signed one here. */
  onOldApp: (id: string, name: string) => void;
  /** A device or a second key was met. */
  onNews: () => void;
}

export class PartyWire {
  private readonly opts: PartyWireOptions;
  private readonly line: SignedLine<Content>;
  /** Players who signed something here. */
  private readonly signers = new Set<string>();
  /** This device's own public key. */
  private ownSeal: string | null = null;

  constructor(opts: PartyWireOptions) {
    this.opts = opts;
    void devicePublicKey(opts.myId).then((key) => (this.ownSeal = key));
    this.line = new SignedLine<Content>({
      scope: 'party',
      roomId: opts.roomId,
      myId: opts.myId,
      send: opts.send,
      isKnown: (id, seal) => partyDeviceKeys.keyOf(opts.roomId, id) === seal,
      isUrgent: opts.isHost,
      kindOf: (message) => message.type ?? 'STATE',
      // The host answers every ping with its state.
      isRepeatable: (message) => message.type === undefined,
      onMessage: (message, proof, isRepeat) => this.pass(message, proof, isRepeat),
      onUnsigned: (message) => this.noteOldApp(message),
    });
  }

  get myId(): string {
    return this.opts.myId;
  }

  /** Whether a device proved here that it signs as player `id`. */
  hasSigned(id: string): boolean {
    return this.signers.has(id);
  }

  /** Asks the others for their signing keys, once messages can go out. */
  start(): void {
    this.line.start();
  }

  stop(): void {
    this.line.stop();
  }

  publish(message: Content): void {
    this.line.publish(message);
  }

  receive(message: PartyMessage): void {
    this.line.receive(message);
  }

  /** Resolves when everything published so far is out. */
  idle(): Promise<void> {
    return this.line.idle();
  }

  private pass(message: Content, proof: MessageProof | null, isRepeat: boolean): void {
    const { opts } = this;
    if (!proof) return opts.onMessage(message, null, false);
    const { by, seal, sign } = proof;
    const from = { by, page: sign };
    // A ping speaks for its signer only.
    if (message.type === 'PARTY_PRESENCE' && message.player?.id !== by) return;
    if (by === opts.myId) {
      if (seal === this.ownSeal) opts.onMessage(message, from, isRepeat);
      else opts.onOwnId(seal);
      return;
    }
    if (partyDeviceKeys.learn(opts.roomId, by, seal)) opts.onNews();
    if (partyDeviceKeys.keyOf(opts.roomId, by) === seal) {
      this.signers.add(by);
      opts.onMessage(message, from, isRepeat);
    } else if (message.type) opts.onForeign(from, String(message.player.name));
  }

  private noteOldApp(message: Content): void {
    if (message.type !== 'PARTY_PRESENCE' || typeof message.player?.id !== 'string') return;
    const { id, name } = message.player;
    // Anybody can send this: it says nothing about a device that does sign.
    if (id !== this.opts.myId && !this.hasSigned(id)) this.opts.onOldApp(id, String(name));
  }
}
