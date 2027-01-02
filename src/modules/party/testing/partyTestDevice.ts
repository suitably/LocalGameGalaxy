/**
 * Another device in a party room, for tests of the party manager [ID: MODULES-PARTY-TEST-DEVICE]
 *
 * It has its own keys and sends what a test wants over `fakeBroker` (the test mocks `mqtt` with it),
 * signed like the real app does, or by an attacker with a modified one: `as` claims another player,
 * `keys` borrows another device's public key. It answers questions about its signing keys unless it
 * is `isGone`.
 */
import { vi } from 'vitest';
import {
  SigningKeys,
  generateSealKeyPair,
  packPublicKey,
  signMessage,
  type DeviceIdentity,
  type KeyTalk,
} from '../../room-game/sealed';
import { MqttMailboxService } from '../../sync';
import { getRoomKey } from '../../sync/roomKeys';
import { PartyWire, type PartyMessage } from '../logic/partyWire';
import type {
  PartyPlayer,
  PartyPresenceMessage,
  PartyRoomState,
} from '../logic/universalPartyManager';

/** The insides of a `PartyWire` that the test device needs so that no time passes while it answers. */
interface WireUnderTest {
  idle: () => Promise<void>;
  line: { keys: SigningKeys; sent: Record<string, number> };
}

/** Forgets when `keys` last asked or answered: a test decides itself when time passes. */
const withoutPause = (keys: SigningKeys): SigningKeys =>
  Object.assign(keys, { askedAt: -Infinity, answeredAt: -Infinity });

/** The test's `fakeBroker` (`modules/sync/testing`). */
export interface Broker {
  on: (topic: string) => { payload: string }[];
  deliver: (topic: string, payload: string) => void;
}

interface SendOptions {
  /** Player id the message is signed as; default: this device's. */
  as?: string;
  keys?: Partial<DeviceIdentity>;
  /** Changes the message after it was signed. */
  forge?: (message: object) => object;
  /** Sent before the device under test came: only signed here. */
  isEarlier?: boolean;
}

type PingOptions = SendOptions & {
  player?: Partial<PartyPlayer>;
  host?: PartyPresenceMessage['host'];
} & Pick<PartyPresenceMessage, 'leaving' | 'stammtisch'>;

/** The open page of the device as one player. */
interface Page {
  keys: SigningKeys;
  sent: Record<string, number>;
}

export class PartyTestDevice {
  readonly id: string;
  /** Packed public device key. */
  readonly seal: string;
  /** The device answers nobody any more; what it sent before can still be delivered. */
  isGone = false;
  private readonly broker: Broker;
  private readonly roomId: string;
  private readonly keyPair: CryptoKeyPair;
  private readonly mailbox: MqttMailboxService<PartyMessage>;
  private readonly joinedAt = Date.now();
  private readonly pages = new Map<string, Page>();

  private constructor(
    broker: Broker,
    roomId: string,
    id: string,
    keyPair: CryptoKeyPair,
    seal: string,
  ) {
    this.broker = broker;
    this.roomId = roomId;
    this.id = id;
    this.keyPair = keyPair;
    this.seal = seal;
    this.mailbox = new MqttMailboxService<PartyMessage>({
      topicPrefix: 'lgg/party',
      keyFor: () => getRoomKey(roomId),
    });
  }

  static async open(broker: Broker, roomId: string, id: string): Promise<PartyTestDevice> {
    const pair = await generateSealKeyPair();
    return new PartyTestDevice(broker, roomId, id, pair, await packPublicKey(pair.publicKey));
  }

  /** Its page is loaded anew: a new signing key, the same device key. */
  reload(): void {
    this.pages.clear();
  }

  private pageOf(id: string): Page {
    let page = this.pages.get(id);
    if (!page) {
      const keyPair = Promise.resolve(this.keyPair);
      const keys = new SigningKeys({
        myId: id,
        channel: `party_${this.roomId}`,
        keyPair,
        isKnown: () => true,
        isUrgent: () => true,
        onDue: () => {},
      });
      page = { keys, sent: {} };
      this.pages.set(id, page);
    }
    return page;
  }

  /** The public keys it signs with as player `id`. */
  async identity(id = this.id): Promise<DeviceIdentity> {
    return (await this.pageOf(id).keys.signer)!.identity;
  }

  /** Answers what the device under test wants to know after the last message. */
  private async answer({ line }: WireUnderTest): Promise<void> {
    const question = await withoutPause(line.keys).talk({ ...line.sent }, Date.now());
    if (!question?.ask || this.isGone) return;
    for (const { keys, sent } of this.pages.values()) {
      withoutPause(keys).heardQuestion(question, Date.now());
      const answer: KeyTalk | null = await keys.talk({ ...sent }, Date.now());
      if (answer) await this.raw({ type: 'ROOM_KEYS', roomId: this.roomId, ...answer });
    }
  }

  /** Sends exactly this and waits until the device under test has judged it. */
  async raw(message: object): Promise<void> {
    const topic = `lgg/party/party_${this.roomId}`;
    const receive = vi.spyOn(PartyWire.prototype, 'receive');
    const before = this.broker.on(topic).length;
    receive.mockClear();
    await this.mailbox.publish(`party_${this.roomId}`, message as PartyMessage);
    const text = JSON.stringify(message);
    // Repeated: the device under test may still be subscribing.
    const call = await vi.waitFor(() => {
      const sent = this.broker.on(topic).slice(before);
      sent.forEach((m) => this.broker.deliver(topic, m.payload));
      const index = receive.mock.calls.findIndex(([heard]) => JSON.stringify(heard) === text);
      if (index < 0) throw new Error('The message has not arrived yet.');
      return index;
    });
    // Not the last call: the room of the test before may still hear its own late pings (#2610).
    const wire = receive.mock.contexts[call] as unknown as WireUnderTest;
    await wire.idle();
    if ((message as { type?: string }).type !== 'ROOM_KEYS') await this.answer(wire);
  }

  async send(message: object, { as, keys, forge, isEarlier }: SendOptions = {}): Promise<object> {
    const by = as ?? this.id;
    const { keys: page, sent: counts } = this.pageOf(by);
    const { privateKey, identity } = (await page.signer)!;
    const kind = (message as { type?: string }).type ?? 'STATE';
    const at = (counts[kind] = (counts[kind] ?? 0) + 1);
    const sender = { by, ...identity, ...keys, at };
    const signed = await signMessage('party', message, privateKey, sender);
    const sent = forge?.(signed) ?? signed;
    if (!isEarlier) await this.raw(sent);
    return sent;
  }

  ping(options: PingOptions = {}): Promise<object> {
    const { player, host = { id: '', epoch: 0 }, leaving, stammtisch, ...how } = options;
    const id = how.as ?? this.id;
    const base = { id, name: id, avatarColor: '#000', isHost: false, score: 0 };
    return this.send(
      {
        type: 'PARTY_PRESENCE',
        roomId: this.roomId,
        player: { ...base, joinedAt: this.joinedAt, ...player },
        host,
        leaving,
        stammtisch,
      },
      how,
    );
  }

  /** Pings as the host of `state`. */
  pingAsHost(state: Pick<PartyRoomState, 'hostEpoch'>, options: PingOptions = {}): Promise<object> {
    return this.ping({ host: { id: this.id, epoch: state.hostEpoch ?? 0 }, ...options });
  }

  state(state: PartyRoomState, options: SendOptions = {}): Promise<object> {
    return this.send(state, options);
  }

  close(): void {
    this.mailbox.disconnect();
  }
}
