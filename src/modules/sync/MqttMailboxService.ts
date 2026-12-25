/**
 * Generic MQTT Mailbox Service [ID: MODULES-SYNC-MQTT]
 *
 * Provides a resilient, serverless MQTT communication layer over public WSS brokers
 * with automatic reconnect, message deduplication, and LZString compression.
 * Failover: it connects to every listed broker at once, publishes and subscribes on each and
 * drops the copies it receives twice. Two devices reach each other as long as they share one
 * reachable broker, so a blocked broker (DNS filter, outage) does not empty the room.
 * Payloads of a channel with a room key are end-to-end encrypted (`roomCrypto.ts`, ADR 0009);
 * only the last-state messages a late joiner needs are retained (`retain` option).
 *
 * Following SOLID Dependency Inversion (DIP):
 * This service contains NO game-specific domain logic or engine imports.
 * Games inject their own typed listeners to handle snapshots and state transitions.
 */

import mqtt, { type MqttClient } from 'mqtt';
import LZString from 'lz-string';
import { decryptPayload, encryptPayload, parseEncryptedEnvelope } from './roomCrypto';
import { getRoomKey } from './roomKeys';
import { RecentMessages } from './recentMessages';
import { KeyedQueue } from '../../lib/keyedQueue';
import { BASE36_ALPHABET, localId, randomString } from '../../lib/secureRandom';

export const DEFAULT_BROKER_URLS = [
  'wss://broker.hivemq.com:8884/mqtt',
  // fallback inside the EU instead of broker.emqx.io (#645)
  'wss://test.mosquitto.org:8081',
];

export interface MqttEnvelope<T> {
  version: number;
  channelId: string;
  senderClientId: string;
  timestamp: number;
  payload: T;
}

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
  /** Room key of a channel (base64url) or `null` for a legacy plaintext room; default `getRoomKey`. */
  keyFor?: (channelId: string) => string | null;
  /** Whether the broker keeps this message for late joiners (last state only); default never. */
  retain?: (payload: T) => boolean;
}

type PublishOptions = { qos: 1; retain: boolean };

/** One broker connection. */
interface BrokerLink {
  url: string;
  client: MqttClient;
  /** Last retained message per topic that this broker has not received yet (it was down). */
  missedRetained: Map<string, { wire: string; options: PublishOptions }>;
}

/** The longest one that every MQTT 3.1.1 broker has to accept. */
const MQTT_CLIENT_ID_LENGTH = 23;

export class MqttMailboxService<T> {
  private links: BrokerLink[] | null = null;
  /** Publishes waiting for the first broker to connect. */
  private waiting: ((link: BrokerLink) => void)[] = [];
  private subscribedChannels: Set<string> = new Set();
  private listeners: Map<string, Set<MessageListener<T>>> = new Map();
  private globalListeners: Set<MessageListener<T>> = new Set();
  /** Names this device in its messages (own echoes are ignored); every room member reads it. */
  private readonly senderId: string;
  private readonly topicPrefix: string;
  private readonly brokerUrls: string[];
  private readonly useCompression: boolean;
  /** Drops the copy a second broker delivers. */
  private readonly recent = new RecentMessages();
  private readonly keyFor: (channelId: string) => string | null;
  private readonly retainFor: (payload: T) => boolean;
  private lockedListeners: Set<(channelId: string) => void> = new Set();
  /** Handles the messages of a topic one after the other, from all brokers together (#1489). */
  private readonly receiveQueue = new KeyedQueue();
  /** Keeps encryption (async) in publish order. */
  private sealQueue: Promise<unknown> = Promise.resolve();
  /** Since when no broker is connected (`null`: connected, or not trying yet). */
  private downSince: number | null = null;

  constructor(options: MqttMailboxOptions<T>) {
    this.topicPrefix = options.topicPrefix.endsWith('/')
      ? options.topicPrefix
      : `${options.topicPrefix}/`;
    this.brokerUrls =
      options.brokerUrls && options.brokerUrls.length > 0
        ? options.brokerUrls
        : DEFAULT_BROKER_URLS;
    this.useCompression = options.useCompression ?? true;
    this.keyFor = options.keyFor ?? getRoomKey;
    this.retainFor = options.retain ?? (() => false);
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
    this.downSince = Date.now();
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
    const link: BrokerLink = { url: brokerUrl, client, missedRetained: new Map() };

    client.on('connect', () => {
      this.setConnected(true);
      for (const channelId of this.subscribedChannels) {
        client.subscribe(this.getTopic(channelId), { qos: 1 });
      }
      for (const [topic, { wire, options }] of link.missedRetained) {
        client.publish(topic, wire, options);
      }
      link.missedRetained.clear();
      for (const send of this.waiting.splice(0)) send(link);
    });

    client.on('close', () => this.setConnected(this.connectedLinks().length > 0));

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
        if (!rawStr) return;

        let decompressed = rawStr;
        if (rawStr.startsWith('LZ:')) {
          decompressed = LZString.decompressFromUTF16(rawStr.slice(3)) || '';
        }

        if (!decompressed) return;

        const envelope: MqttEnvelope<T> = JSON.parse(decompressed);
        if (!envelope || envelope.channelId !== channelId) {
          return;
        }

        // Ignore own echo messages
        if (envelope.senderClientId === this.senderId) {
          return;
        }

        // The same message arrives once per shared broker (and again as retained on reconnect).
        if (this.recent.seenBefore(channelId, decompressed)) return;

        // Notify specific channel listeners
        const channelListeners = this.listeners.get(channelId);
        if (channelListeners) {
          for (const listener of channelListeners) {
            try {
              await listener(envelope.payload, channelId, envelope.timestamp);
            } catch (err) {
              console.warn(`[MqttMailbox:${this.topicPrefix}] Channel listener error:`, err);
            }
          }
        }

        // Notify global listeners
        for (const listener of this.globalListeners) {
          try {
            await listener(envelope.payload, channelId, envelope.timestamp);
          } catch (err) {
            console.warn(`[MqttMailbox:${this.topicPrefix}] Global listener error:`, err);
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

  /**
   * Plain wire string of a message, or `null` to ignore it: an encrypted room drops plaintext and
   * anything that fails to decrypt; a room without a key cannot read encrypted messages.
   */
  private async openWire(channelId: string, wire: string): Promise<string | null> {
    const key = this.keyFor(channelId);
    const encrypted = parseEncryptedEnvelope(wire) !== null;
    if (key) return encrypted ? decryptPayload(wire, key) : null;
    if (encrypted) {
      for (const listener of this.lockedListeners) listener(channelId);
      return null;
    }
    return wire;
  }

  private setConnected(connected: boolean): void {
    // While down, `downSince` stays at the first failure: retries do not restart the clock.
    if (connected) this.downSince = null;
    else this.downSince ??= Date.now();
  }

  /** Since when no broker answers (ms), or `null` while connected or before the first use. */
  public get disconnectedSince(): number | null {
    return this.links ? this.downSince : null;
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

  public subscribe(channelId: string, listener: MessageListener<T>): () => void {
    this.subscribedChannels.add(channelId);

    this.listeners.set(channelId, (this.listeners.get(channelId) ?? new Set()).add(listener));

    this.getLinks();
    for (const { client } of this.connectedLinks()) {
      client.subscribe(this.getTopic(channelId), { qos: 1 });
    }

    return () => {
      const channelSet = this.listeners.get(channelId);
      if (channelSet) {
        channelSet.delete(listener);
        if (channelSet.size === 0) {
          this.listeners.delete(channelId);
          this.subscribedChannels.delete(channelId);
          for (const { client } of this.connectedLinks()) {
            client.unsubscribe(this.getTopic(channelId));
          }
        }
      }
    };
  }

  public subscribeGlobal(listener: MessageListener<T>): () => void {
    this.globalListeners.add(listener);
    return () => void this.globalListeners.delete(listener);
  }

  public syncSubscribedChannels(channelIds: string[]): void {
    const newSet = new Set(channelIds.filter(Boolean));
    this.getLinks();
    const connected = this.connectedLinks();

    for (const id of newSet) {
      if (!this.subscribedChannels.has(id)) {
        this.subscribedChannels.add(id);
        for (const { client } of connected) client.subscribe(this.getTopic(id), { qos: 1 });
      }
    }

    for (const id of this.subscribedChannels) {
      if (!newSet.has(id)) {
        this.subscribedChannels.delete(id);
        this.recent.forget(id);
        for (const { client } of connected) client.unsubscribe(this.getTopic(id));
      }
    }
  }

  public publish(channelId: string, payload: T): Promise<boolean> {
    const envelope: MqttEnvelope<T> = {
      version: 1,
      channelId,
      senderClientId: this.senderId,
      timestamp: Date.now(),
      payload,
    };

    const json = JSON.stringify(envelope);
    this.recent.seenBefore(channelId, json);

    let messageToSend = json;
    if (this.useCompression) {
      const compressed = LZString.compressToUTF16(json);
      if (compressed && compressed.length < json.length) {
        messageToSend = `LZ:${compressed}`;
      }
    }

    const key = this.keyFor(channelId);
    const sealed = this.sealQueue.then(() =>
      key ? encryptPayload(messageToSend, key) : messageToSend,
    );
    this.sealQueue = sealed.catch(() => undefined);
    const options: PublishOptions = { qos: 1, retain: this.retainFor(payload) };
    const topic = this.getTopic(channelId);
    const links = this.getLinks();

    return sealed.then(
      (wire) =>
        new Promise<boolean>((resolve) => {
          const send = (link: BrokerLink) =>
            link.client.publish(topic, wire, options, (err) => {
              if (err) {
                console.warn(
                  '[MqttMailbox:%s] Failed to publish to %s:',
                  this.topicPrefix,
                  topic,
                  err,
                );
              }
              // The first broker that answers decides; later calls of `resolve` are ignored.
              resolve(!err);
            });
          const connected = this.connectedLinks();
          for (const link of links) {
            // A broker that is down gets the last state once it is back, for late joiners there.
            if (!link.client.connected && options.retain) {
              link.missedRetained.set(topic, { wire, options });
            }
          }
          if (connected.length > 0) connected.forEach(send);
          else {
            this.waiting.push((link) => {
              link.missedRetained.delete(topic);
              send(link);
            });
          }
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
    this.waiting = [];
    this.recent.clear();
    this.receiveQueue.clear();
    this.subscribedChannels.clear();
    this.listeners.clear();
    this.globalListeners.clear();
    this.lockedListeners.clear();
    this.downSince = null;
  }
}
