/**
 * Generic MQTT Mailbox Service [ID: MODULES-SYNC-MQTT]
 *
 * Provides a resilient, serverless MQTT communication layer over public WSS brokers
 * with automatic reconnect, message deduplication, and LZString compression.
 * Failover: it connects to every listed broker at once, publishes and subscribes on each and
 * drops the copies it receives twice. Two devices reach each other as long as they share one
 * reachable broker, so a blocked broker (DNS filter, outage) does not empty the room.
 * Every payload is end-to-end encrypted with the channel's room key (`roomCrypto.ts`, ADR 0009); a
 * channel without a key neither sends nor takes anything (#2520);
 * only the last-state messages a late joiner needs are retained (`retain` option).
 * A message that is not retained is carried out once, also if somebody records it at the broker and
 * sends it again (`messageNumbers.ts`, #2194).
 * While no broker is connected, `offlineOutbox.ts` keeps what still counts afterwards (#1304).
 *
 * Following SOLID Dependency Inversion (DIP):
 * This service contains NO game-specific domain logic or engine imports.
 * Games inject their own typed listeners to handle snapshots and state transitions.
 */

import mqtt from 'mqtt';
import { publishToBrokers, type BrokerLink, type WaitingMessage } from './brokerPublish';
import { decryptPayload, encryptPayload, parseEncryptedEnvelope } from './roomCrypto';
import { getRoomKey } from './roomKeys';
import { ChannelKeys } from './channelKeys';
import { ChannelListeners } from './channelListeners';
import { compressText, decompressText, type MqttEnvelope } from './mailboxEnvelope';
import { MessageNumbers } from './messageNumbers';
import { RecentMessages } from './recentMessages';
import { OfflineOutbox } from './offlineOutbox';
import { MissedStates, type MissedListener } from './missedStates';
import { OutageWatch } from './outageWatch';
import { KeyedQueue } from '../../lib/keyedQueue';
import { BASE36_ALPHABET, localId, randomString } from '../../lib/secureRandom';

export const DEFAULT_BROKER_URLS = [
  'wss://broker.hivemq.com:8884/mqtt',
  // fallback inside the EU instead of broker.emqx.io (#645)
  'wss://test.mosquitto.org:8081',
];

export type MessageListener<T> = (
  payload: T,
  channelId: string,
  timestamp: number,
) => Promise<void> | void;

export interface MqttMailboxOptions<T = unknown> {
  topicPrefix: string;
  clientPrefix?: string;
  brokerUrls?: string[];
  useCompression?: boolean;
  /** Room key of a channel (base64url), or `null`: nothing is sent or taken; default `getRoomKey`. */
  keyFor?: (channelId: string) => string | null;
  /** Whether the broker keeps this message for late joiners (last state only); default never. */
  retain?: (payload: T) => boolean;
  /**
   * Which messages are taken without a number although they are not retained; default none. Somebody
   * can record and repeat them, so the receiver must not act on them (#2225).
   */
  takesUnnumbered?: (payload: T) => boolean;
  /**
   * For messages that are not retained: a name if only the channel's newest message of that name
   * counts, which then outlasts an outage of any length. Default `null`: every message counts, and
   * is dropped when no broker connects in time (`offlineOutbox.ts`). Retained ones are always kept.
   */
  newestOf?: (payload: T) => string | null;
}

/** The longest one that every MQTT 3.1.1 broker has to accept. */
const MQTT_CLIENT_ID_LENGTH = 23;

export class MqttMailboxService<T> {
  private links: BrokerLink[] | null = null;
  /** Publishes waiting for the first broker to connect. */
  private readonly outbox = new OfflineOutbox<WaitingMessage>();
  /** The channels the brokers send, each for one of the listeners below. */
  private subscribedChannels: Set<string> = new Set();
  /** Opens a channel again when this device gets its key. */
  private readonly keys: ChannelKeys;
  private readonly listeners = new ChannelListeners<T>();
  /** Names this device in its messages (own echoes are ignored); every room member reads it. */
  private readonly senderId: string;
  private readonly topicPrefix: string;
  private readonly brokerUrls: string[];
  private readonly useCompression: boolean;
  /** Drops the copy a second broker delivers of a message without a number (a kept state). */
  private readonly recent = new RecentMessages();
  private readonly numbers: MessageNumbers;
  private readonly keyFor: (channelId: string) => string | null;
  private readonly retainFor: (payload: T) => boolean;
  private readonly takesUnnumbered: (payload: T) => boolean;
  private readonly newestOf: (payload: T) => string | null;
  private lockedListeners: Set<(channelId: string) => void> = new Set();
  private sentListeners: Set<(channelId: string, payload: T) => void> = new Set();
  /** Handles the messages of a topic one after the other, from all brokers together (#1489). */
  private readonly receiveQueue = new KeyedQueue();
  /** Keeps encryption (async) in publish order. */
  private sealQueue: Promise<unknown> = Promise.resolve();
  private readonly outage = new OutageWatch();
  private missedListener: MissedListener | null = null;

  constructor(options: MqttMailboxOptions<T>) {
    this.topicPrefix = options.topicPrefix.endsWith('/')
      ? options.topicPrefix
      : `${options.topicPrefix}/`;
    this.numbers = new MessageNumbers(this.topicPrefix);
    this.brokerUrls = options.brokerUrls?.length ? options.brokerUrls : DEFAULT_BROKER_URLS;
    this.useCompression = options.useCompression ?? true;
    this.keyFor = options.keyFor ?? getRoomKey;
    this.keys = new ChannelKeys(this.keyFor, (channelId) => this.openChannel(channelId));
    this.retainFor = options.retain ?? (() => false);
    this.takesUnnumbered = options.takesUnnumbered ?? (() => false);
    this.newestOf = options.newestOf ?? (() => null);
    const prefix = options.clientPrefix || 'lgg_sync';
    this.senderId = `${localId(prefix)}_${Date.now()}`;
  }

  private getTopic(channelId: string): string {
    return `${this.topicPrefix}${channelId}`;
  }

  private getChannelIdFromTopic(topic: string): string | null {
    return topic.startsWith(this.topicPrefix) ? topic.slice(this.topicPrefix.length) : null;
  }

  private connectedLinks(): BrokerLink[] {
    return (this.links ?? []).filter((link) => link.client.connected);
  }

  private getLinks(): BrokerLink[] {
    if (this.links) return this.links;
    this.outage.down();
    // Same order as the list; duplicates would only double the traffic.
    this.links = [...new Set(this.brokerUrls)].map((url) => this.openLink(url));
    return this.links;
  }

  private openLink(brokerUrl: string): BrokerLink {
    const client = mqtt.connect(brokerUrl, {
      // Never sent in a message: whoever connects with the id of another client disconnects it.
      clientId: randomString(MQTT_CLIENT_ID_LENGTH, BASE36_ALPHABET),
      clean: true,
      keepalive: 60,
      connectTimeout: 10000,
      reconnectPeriod: 5000,
    });
    const link: BrokerLink = { client, missed: new MissedStates() };

    client.on('connect', () => {
      const isBack = this.outage.up();
      for (const channelId of this.subscribedChannels) {
        client.subscribe(this.getTopic(channelId), { qos: 1 });
      }
      const waiting = this.outbox.takeAll();
      // A state in the outbox goes out from there, in order with the messages around it.
      const inOutbox = new Set(waiting.map(({ slot }) => slot));
      link.missed.isBack(inOutbox, this.missedListener);
      for (const { send } of waiting) send(link);
      const dropped = this.outbox.takeDropped();
      if (isBack || dropped) this.outage.tellBack();
    });

    client.on('close', () => {
      if (this.connectedLinks().length === 0) this.outage.down();
      // Else mqtt.js sends them again on the next connection, before anybody can decide (#2305).
      if (this.missedListener) link.missed.takeBack(client);
    });

    client.on('error', (err) => {
      console.warn(`[MqttMailbox:${this.topicPrefix}] Broker error (${brokerUrl}):`, err);
    });

    const handle = async (topic: string, message: Buffer) => {
      if (!message || message.length === 0) return;

      const channelId = this.getChannelIdFromTopic(topic);
      if (!channelId || !this.subscribedChannels.has(channelId)) return;

      try {
        const wire = message.toString();
        if (!wire || wire === '{}') return;
        const rawStr = await this.openWire(channelId, wire);
        const decompressed = rawStr && decompressText(rawStr);
        if (!decompressed) return;

        const envelope: MqttEnvelope<T> = JSON.parse(decompressed);
        if (!envelope || envelope.channelId !== channelId) {
          return;
        }

        // Ignore own echo messages
        if (envelope.senderClientId === this.senderId) {
          return;
        }

        // Before it counts as seen: the last listener may have left during the decryption.
        if (!this.listeners.isNeeded(channelId)) return;

        // The same message arrives once per shared broker, again as retained on reconnect, and
        // whenever a stranger repeats it. Only a kept state, whose receivers refuse an older one, and
        // what `takesUnnumbered` names may come without a number: comparing the last ones is enough.
        const isNew =
          envelope.number === undefined
            ? this.mayLackNumber(envelope.payload) &&
              !this.recent.seenBefore(channelId, decompressed)
            : this.numbers.isNew(channelId, envelope.senderClientId, envelope.number);
        if (!isNew) return;

        for (const [kind, listener] of this.listeners.takers(channelId)) {
          try {
            await listener(envelope.payload, channelId, envelope.timestamp);
          } catch (err) {
            console.warn(`[MqttMailbox:${this.topicPrefix}] ${kind} listener error:`, err);
          }
        }
      } catch (err) {
        console.warn(`[MqttMailbox:${this.topicPrefix}] Failed to parse message:`, err);
      }
    };
    // Decryption and listeners are async, and mqtt.js does not wait for either.
    client.on('message', (topic, message) =>
      this.receiveQueue.run(topic, () => handle(topic, message)),
    );

    return link;
  }

  private mayLackNumber(payload: T): boolean {
    return this.retainFor(payload) || this.takesUnnumbered(payload);
  }

  /**
   * Plain wire string of a message, or `null` to ignore it: plaintext, which anybody can write, and
   * what this device cannot decrypt.
   */
  private async openWire(channelId: string, wire: string): Promise<string | null> {
    if (parseEncryptedEnvelope(wire) === null) return null;
    const key = this.keyFor(channelId);
    if (key) return decryptPayload(wire, key);
    for (const listener of this.lockedListeners) listener(channelId);
    return null;
  }

  /** Since when no broker answers (ms), or `null` while connected or before the first use. */
  public get disconnectedSince(): number | null {
    return this.links ? this.outage.downSince : null;
  }

  /** Tries the unreachable brokers again now instead of at the next automatic reconnect. */
  public reconnect(): void {
    for (const { client } of this.links ?? []) {
      if (!client.connected) client.reconnect();
    }
  }

  /** Called when an encrypted message arrives on a channel this device has no key for. */
  public onLockedChannel(listener: (channelId: string) => void): () => void {
    this.lockedListeners.add(listener);
    return () => void this.lockedListeners.delete(listener);
  }

  /**
   * Called once per outage, when a broker is back after none was connected: messages of others that
   * are not retained were missed, own ones may have been dropped. Who relies on such messages sends,
   * or asks for, the whole state then. After the first connection only if own ones were dropped.
   */
  public onBack(listener: () => void): () => void {
    return this.outage.onBack(listener);
  }

  /**
   * Called when a broker took a message of this device, also one that waited for the connection;
   * once per broker. `publish` answers only for the first 10 s.
   */
  public onSent(listener: (channelId: string, payload: T) => void): () => void {
    this.sentListeners.add(listener);
    return () => void this.sentListeners.delete(listener);
  }

  /**
   * For channels several devices write to: a broker that comes back does not get the last state this
   * device sent, which another device may have replaced since (#2274), nor one it left unconfirmed
   * (#2305). `listener` is told the channel instead and publishes what counts now.
   */
  public leaveMissedTo(listener: (channelId: string) => void): void {
    this.missedListener = (topic) => listener(topic.slice(this.topicPrefix.length));
  }

  /** Has the brokers send the channel, starting with what they keep. */
  private openChannel(channelId: string): void {
    this.subscribedChannels.add(channelId);
    this.keys.opened(channelId);
    this.numbers.open(channelId);
    this.getLinks();
    for (const { client } of this.connectedLinks())
      client.subscribe(this.getTopic(channelId), { qos: 1 });
  }

  /** Ends the channel unless somebody still listens to it. */
  private leaveChannel(channelId: string): void {
    if (this.listeners.isNeeded(channelId)) return;
    this.subscribedChannels.delete(channelId);
    this.keys.left(channelId);
    for (const { client } of this.connectedLinks()) client.unsubscribe(this.getTopic(channelId));
  }

  /** The next screen that listens gets again what only a stand-in has taken so far. */
  private relieveStandIn(channelId: string): void {
    if (this.listeners.hasOnlyStandIn(channelId)) this.recent.forget(channelId);
  }

  public subscribe(channelId: string, listener: MessageListener<T>): () => void {
    this.relieveStandIn(channelId);
    this.listeners.add(channelId, listener);
    this.openChannel(channelId);

    return () => {
      this.listeners.remove(channelId, listener);
      this.leaveChannel(channelId);
    };
  }

  /**
   * Hears a channel while no screen does (one stand-in per channel): `listener` gets what the
   * brokers keep and what comes, but nothing as long as anybody else listens. Returns the end.
   */
  public standIn(channelId: string, listener: MessageListener<T>): () => void {
    this.listeners.setStandIn(channelId, listener);
    if (this.listeners.hasOnlyStandIn(channelId)) this.openChannel(channelId);
    return () => {
      this.relieveStandIn(channelId);
      this.listeners.removeStandIn(channelId, listener);
      this.leaveChannel(channelId);
    };
  }

  /** The last one to leave ends the channels nobody else listens to: what comes counts as unread. */
  public subscribeGlobal(listener: MessageListener<T>): () => void {
    this.listeners.global.add(listener);
    return () => {
      this.listeners.global.delete(listener);
      if (this.links && this.listeners.global.size === 0) this.syncSubscribedChannels([]);
    };
  }

  public syncSubscribedChannels(channelIds: string[]): void {
    const listed = new Set(channelIds.filter(Boolean));
    this.getLinks();

    for (const id of listed) {
      // Listed is not enough: without a listener the channel may have ended since.
      if (this.listeners.isHeard(id) && this.subscribedChannels.has(id)) continue;
      this.relieveStandIn(id);
      this.openChannel(id);
    }
    this.listeners.listed = listed;

    for (const id of this.subscribedChannels) {
      if (listed.has(id)) continue;
      this.leaveChannel(id);
      if (!this.subscribedChannels.has(id)) this.recent.forget(id);
    }
  }

  /**
   * Resolves with whether a broker took the message, `false` once every connected one failed. With
   * no broker connected it waits a short time (`offlineOutbox.ts`), then resolves with `false`; a
   * last state still goes out later. Without the channel's key it is `false` at once and nothing is
   * kept for later: who gets the key publishes what counts then.
   */
  public publish(channelId: string, payload: T): Promise<boolean> {
    const key = this.keyFor(channelId);
    if (!key) return Promise.resolve(false);

    const retain = this.retainFor(payload);
    const envelope: MqttEnvelope<T> = {
      version: 1,
      channelId,
      senderClientId: this.senderId,
      timestamp: Date.now(),
      number: retain ? undefined : this.numbers.next(channelId, this.senderId),
      payload,
    };

    const json = JSON.stringify(envelope);
    this.recent.seenBefore(channelId, json);

    const messageToSend = this.useCompression ? compressText(json) : json;

    const sealed = this.sealQueue.then(() => encryptPayload(messageToSend, key));
    this.sealQueue = sealed.catch(() => undefined);
    const topic = this.getTopic(channelId);
    const newestOf = this.newestOf(payload);
    // A topic holds one retained message, so it is the slot.
    const slot = retain ? topic : newestOf === null ? null : `${topic}|${newestOf}`;
    const links = this.getLinks();

    return sealed.then(
      (wire) =>
        publishToBrokers(links, this.outbox, {
          topic,
          wire,
          retain,
          slot,
          onTaken: () => {
            for (const listener of this.sentListeners) listener(channelId, payload);
          },
          onFailed: (err) =>
            console.warn('[MqttMailbox:%s] Failed to publish to %s:', this.topicPrefix, topic, err),
        }),
      (err) => {
        console.warn('[MqttMailbox:%s] Failed to encrypt for %s:', this.topicPrefix, topic, err);
        return false;
      },
    );
  }

  public disconnect(): void {
    for (const { client } of this.links ?? []) client.end(true);
    this.links = null;
    this.keys.clear();
    this.outbox.clear();
    this.recent.clear();
    this.receiveQueue.clear();
    this.subscribedChannels.clear();
    this.listeners.clear();
    this.lockedListeners.clear();
    this.sentListeners.clear();
    this.outage.clear();
  }
}
