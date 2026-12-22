/**
 * Another device in a party room, for tests of the party manager [ID: MODULES-PARTY-TEST-DEVICE]
 *
 * It has its own keys and sends what a test wants over `fakeBroker` (the test mocks `mqtt` with it),
 * signed like the real app does, or by an attacker with a modified one: `as` claims another player,
 * `keys` borrows another device's public key.
 */
import { vi } from 'vitest';
import {
  DeviceSeals,
  SealChannel,
  generateSealKeyPair,
  generateSignKeyPair,
  packPublicKey,
  signMessage,
  type DeviceIdentity,
} from '../../room-game/sealed';
import { MqttMailboxService } from '../../sync';
import { getRoomKey } from '../../sync/roomKeys';
import { PartyWire, type PartyMessage } from '../logic/partyWire';
import type {
  PartyPlayer,
  PartyPresenceMessage,
  PartyRoomState,
} from '../logic/universalPartyManager';

/** Everything handed to a `PartyWire` so far has been judged. */
async function judged(receive: { mock: { contexts: unknown[] } }): Promise<void> {
  const wire = receive.mock.contexts.at(-1) as { receiving: Promise<void> } | undefined;
  await wire?.receiving;
}

/** The test's `fakeBroker` (`modules/sync/testing`). */
interface Broker {
  on: (topic: string) => { payload: string }[];
  deliver: (topic: string, payload: string) => void;
}

let count = 0;

interface SendOptions {
  /** Player id the message is signed as; default: this device's. */
  as?: string;
  keys?: Partial<DeviceIdentity>;
  /** Changes the message after it was signed. */
  forge?: (message: object) => object;
}

type PingOptions = SendOptions & {
  player?: Partial<PartyPlayer>;
  host?: PartyPresenceMessage['host'];
} & Pick<PartyPresenceMessage, 'leaving' | 'stammtisch' | 'asks'>;

export class PartyTestDevice {
  readonly id: string;
  readonly identity: DeviceIdentity;
  private readonly broker: Broker;
  private readonly roomId: string;
  private readonly seal: CryptoKeyPair;
  private readonly signKey: CryptoKey;
  private readonly mailbox: MqttMailboxService<PartyMessage>;
  private readonly joinedAt = Date.now();

  private constructor(
    broker: Broker,
    roomId: string,
    id: string,
    seal: CryptoKeyPair,
    signKey: CryptoKey,
    identity: DeviceIdentity,
  ) {
    this.broker = broker;
    this.roomId = roomId;
    this.id = id;
    this.seal = seal;
    this.signKey = signKey;
    this.identity = identity;
    this.mailbox = new MqttMailboxService<PartyMessage>({
      topicPrefix: 'lgg/party',
      keyFor: () => getRoomKey(roomId),
    });
  }

  static async open(broker: Broker, roomId: string, id: string): Promise<PartyTestDevice> {
    const seal = await generateSealKeyPair();
    const sign = await generateSignKeyPair();
    const identity = {
      seal: await packPublicKey(seal.publicKey),
      sign: await packPublicKey(sign.publicKey),
    };
    return new PartyTestDevice(broker, roomId, id, seal, sign.privateKey, identity);
  }

  /** The same device after it got a new signing key (an app from before ADR-0017 was updated). */
  async withNewSignKey(): Promise<PartyTestDevice> {
    const sign = await generateSignKeyPair();
    const identity = { ...this.identity, sign: await packPublicKey(sign.publicKey) };
    return new PartyTestDevice(
      this.broker,
      this.roomId,
      this.id,
      this.seal,
      sign.privateKey,
      identity,
    );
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
    await vi.waitFor(() => {
      const sent = this.broker.on(topic).slice(before);
      sent.forEach((m) => this.broker.deliver(topic, m.payload));
      const got = receive.mock.calls.some(([heard]) => JSON.stringify(heard) === text);
      if (!got) throw new Error('The message has not arrived yet.');
    });
    await judged(receive);
  }

  async send(message: object, { as, keys, forge }: SendOptions = {}): Promise<object> {
    count = Math.max(count + 1, Date.now());
    const by = { by: as ?? this.id, ...this.identity, ...keys, at: count };
    const signed = await signMessage('party', message, this.signKey, by);
    const sent = forge?.(signed) ?? signed;
    await this.raw(sent);
    return sent;
  }

  ping(options: PingOptions = {}): Promise<object> {
    const { player, host = { id: '', epoch: 0 }, leaving, stammtisch, asks, ...how } = options;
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
        asks,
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

  /** Vouches for this device's signing key (or `sign`) to player `to`. */
  async vouch(
    to: string,
    toKey: string,
    { sign = this.identity.sign, as: from = this.id }: { sign?: string; as?: string } = {},
  ): Promise<void> {
    const { roomId } = this;
    const seals = new DeviceSeals({
      seals: new SealChannel(true, Promise.resolve(this.seal)),
      myId: from,
      channel: `party_${roomId}`,
    });
    const box = await seals.seal('signing-key', to, { sign, at: Date.now() }, toKey);
    await this.raw({ type: 'PARTY_KEY_PROOF', roomId, from, to, box });
  }

  close(): void {
    this.mailbox.disconnect();
  }
}
