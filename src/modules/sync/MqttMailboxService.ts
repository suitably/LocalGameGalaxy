/**
 * Generic MQTT Mailbox Service [ID: MODULES-SYNC-MQTT]
 *
 * Provides a resilient, serverless MQTT communication layer over public WSS brokers
 * (HiveMQ, EMQX) with automatic reconnect, message deduplication, and LZString compression.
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
import { localId } from '../../lib/secureRandom';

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

export class MqttMailboxService<T> {
  private client: MqttClient | null = null;
  private subscribedChannels: Set<string> = new Set();
  private listeners: Map<string, Set<MessageListener<T>>> = new Map();
  private globalListeners: Set<MessageListener<T>> = new Set();
  private readonly clientId: string;
  private readonly topicPrefix: string;
  private readonly brokerUrls: string[];
  private readonly useCompression: boolean;
  private brokerIndex = 0;
  private lastProcessedRaw: Map<string, string> = new Map();
  private readonly keyFor: (channelId: string) => string | null;
  private readonly retainFor: (payload: T) => boolean;
  private lockedListeners: Set<(channelId: string) => void> = new Set();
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
    this.clientId = `${localId(prefix)}_${Date.now()}`;
  }

  private getTopic(channelId: string): string {
    return `${this.topicPrefix}${channelId}`;
  }

  private getChannelIdFromTopic(topic: string): string | null {
    if (topic.startsWith(this.topicPrefix)) {
      return topic.slice(this.topicPrefix.length);
    }
    return null;
  }

  private getClient(): MqttClient {
    if (this.client) {
      return this.client;
    }

    const brokerUrl = this.brokerUrls[this.brokerIndex];
    const client = mqtt.connect(brokerUrl, {
      clientId: this.clientId,
      clean: true,
      keepalive: 60,
      connectTimeout: 10000,
      reconnectPeriod: 5000,
    });

    this.downSince = Date.now();
    client.on('connect', () => {
      this.setConnected(true);
      for (const channelId of this.subscribedChannels) {
        const topic = this.getTopic(channelId);
        client.subscribe(topic, { qos: 1 });
      }
    });

    client.on('close', () => this.setConnected(false));

    client.on('error', (err) => {
      console.warn(`[MqttMailbox:${this.topicPrefix}] Broker error (${brokerUrl}):`, err);
      if (this.brokerUrls.length > 1) {
        this.brokerIndex = (this.brokerIndex + 1) % this.brokerUrls.length;
      }
    });

    client.on('message', async (topic, message) => {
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

        // Skip duplicate processing of exact same payload
        if (this.lastProcessedRaw.get(channelId) === decompressed) return;

        const envelope: MqttEnvelope<T> = JSON.parse(decompressed);
        if (!envelope || envelope.channelId !== channelId) {
          return;
        }

        // Ignore own echo messages
        if (envelope.senderClientId === this.clientId) {
          return;
        }

        this.lastProcessedRaw.set(channelId, decompressed);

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
    });

    this.client = client;
    return client;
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
    return this.client ? this.downSince : null;
  }

  /** Tries the broker again now instead of at the next automatic reconnect. */
  public reconnect(): void {
    if (this.client && !this.client.connected) this.client.reconnect();
  }

  /** Called when an encrypted message arrives on a channel this device has no key for. */
  public onLockedChannel(listener: (channelId: string) => void): () => void {
    this.lockedListeners.add(listener);
    return () => {
      this.lockedListeners.delete(listener);
    };
  }

  public subscribe(channelId: string, listener: MessageListener<T>): () => void {
    this.subscribedChannels.add(channelId);

    if (!this.listeners.has(channelId)) {
      this.listeners.set(channelId, new Set());
    }
    this.listeners.get(channelId)!.add(listener);

    const client = this.getClient();
    if (client.connected) {
      client.subscribe(this.getTopic(channelId), { qos: 1 });
    }

    return () => {
      const channelSet = this.listeners.get(channelId);
      if (channelSet) {
        channelSet.delete(listener);
        if (channelSet.size === 0) {
          this.listeners.delete(channelId);
          this.subscribedChannels.delete(channelId);
          if (this.client?.connected) {
            this.client.unsubscribe(this.getTopic(channelId));
          }
        }
      }
    };
  }

  public subscribeGlobal(listener: MessageListener<T>): () => void {
    this.globalListeners.add(listener);
    return () => {
      this.globalListeners.delete(listener);
    };
  }

  public syncSubscribedChannels(channelIds: string[]): void {
    const newSet = new Set(channelIds.filter(Boolean));
    const client = this.getClient();

    for (const id of newSet) {
      if (!this.subscribedChannels.has(id)) {
        this.subscribedChannels.add(id);
        if (client.connected) {
          client.subscribe(this.getTopic(id), { qos: 1 });
        }
      }
    }

    for (const id of this.subscribedChannels) {
      if (!newSet.has(id)) {
        this.subscribedChannels.delete(id);
        this.lastProcessedRaw.delete(id);
        if (client.connected) {
          client.unsubscribe(this.getTopic(id));
        }
      }
    }
  }

  public publish(channelId: string, payload: T): Promise<boolean> {
    const envelope: MqttEnvelope<T> = {
      version: 1,
      channelId,
      senderClientId: this.clientId,
      timestamp: Date.now(),
      payload,
    };

    const json = JSON.stringify(envelope);
    this.lastProcessedRaw.set(channelId, json);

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
    const options = { qos: 1 as const, retain: this.retainFor(payload) };
    const topic = this.getTopic(channelId);
    const client = this.getClient();

    return sealed.then(
      (wire) =>
        new Promise<boolean>((resolve) => {
          const send = () =>
            client.publish(topic, wire, options, (err) => {
              if (err) {
                console.warn(
                  '[MqttMailbox:%s] Failed to publish to %s:',
                  this.topicPrefix,
                  topic,
                  err,
                );
              }
              resolve(!err);
            });
          if (client.connected) send();
          else client.once('connect', send);
        }),
      (err) => {
        console.warn('[MqttMailbox:%s] Failed to encrypt for %s:', this.topicPrefix, topic, err);
        return false;
      },
    );
  }

  public disconnect(): void {
    if (this.client) {
      this.client.end(true);
      this.client = null;
    }
    this.subscribedChannels.clear();
    this.listeners.clear();
    this.globalListeners.clear();
    this.lockedListeners.clear();
    this.downSince = null;
  }
}
