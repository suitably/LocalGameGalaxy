import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MqttMailboxService } from './MqttMailboxService';
import { readableEnvelope, readEnvelope, TEST_KEY } from './testing/readableCrypto';

import LZString from 'lz-string';
import mqtt from 'mqtt';

vi.mock('./roomCrypto', async (original) =>
  (await import('./testing/readableCrypto')).withReadableCrypto(original),
);
// Mock MQTT connect
vi.mock('mqtt', () => {
  return {
    default: {
      connect: vi.fn(() => ({
        on: vi.fn(),
        once: vi.fn(),
        subscribe: vi.fn(),
        unsubscribe: vi.fn(),
        publish: vi.fn((_t, _p, _o, cb) => cb && cb()),
        end: vi.fn(),
        connected: true,
      })),
    },
  };
});

describe('MqttMailboxService', () => {
  let service: MqttMailboxService<{ text: string }>;

  beforeEach(() => {
    service = new MqttMailboxService<{ text: string }>({
      topicPrefix: 'lgg/test/v1',
      clientPrefix: 'test_client',
      useCompression: false,
      keyFor: () => TEST_KEY,
      brokerUrls: ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'],
    });
    vi.clearAllMocks();
  });

  it('subscribes and unsubscribes properly without errors', () => {
    const listener = vi.fn();
    const unsub = service.subscribe('channel-123', listener);

    expect(typeof unsub).toBe('function');
    unsub();
    service.disconnect();
  });

  it('publishes without throwing an exception', () => {
    expect(() => {
      service.publish('channel-123', { text: 'hello' });
    }).not.toThrow();
    service.disconnect();
  });

  it('survives a broker error', () => {
    const listener = vi.fn();
    service.subscribe('channel-123', listener);

    const mockConnect = mqtt.connect as unknown as ReturnType<typeof vi.fn>;
    const mockClient = mockConnect.mock.results[0].value;
    const errorCallback = mockClient.on.mock.calls.find((call: any[]) => call[0] === 'error')?.[1];

    expect(errorCallback).toBeDefined();

    // Trigger error callback to simulate broker failure
    errorCallback(new Error('Broker connection failed'));

    // Failover itself: MqttMailboxService.failover.test.ts
    expect(mockConnect).toHaveBeenCalledTimes(2);
  });

  it('tells nobody the ids it is connected with', async () => {
    service.subscribe('channel-123', vi.fn());
    await service.publish('channel-123', { text: 'hello' });
    const mockConnect = mqtt.connect as unknown as ReturnType<typeof vi.fn>;
    const ids = mockConnect.mock.calls.map(
      ([, options]) => (options as { clientId: string }).clientId,
    );
    const clients = mockConnect.mock.results.map(
      ({ value }) => value as Record<'publish' | 'subscribe', ReturnType<typeof vi.fn>>,
    );
    expect(clients).toHaveLength(2);
    for (const { publish, subscribe } of clients) {
      const sent = JSON.stringify([publish.mock.calls, subscribe.mock.calls]);
      expect(sent).toContain('senderClientId');
      ids.forEach((id) => expect(sent).not.toContain(id));
    }
    expect(new Set(ids).size).toBe(2);
    ids.forEach((id) => expect(id).toMatch(/^[0-9a-z]{23}$/));
    service.disconnect();
  });

  it('handles message decompression, invalid JSON, and echo prevention', async () => {
    const listener = vi.fn();
    service.subscribe('channel-123', listener);

    const mockConnect = mqtt.connect as unknown as ReturnType<typeof vi.fn>;
    const mockClient = mockConnect.mock.results[0].value;
    const messageCallback = mockClient.on.mock.calls.find(
      (call: any[]) => call[0] === 'message',
    )?.[1];

    expect(messageCallback).toBeDefined();

    const ownClientId = (service as any).senderId;
    const otherClientId = 'other_client';

    const validPayload = { text: 'hello' };
    const validEnvelope = {
      version: 1,
      channelId: 'channel-123',
      senderClientId: otherClientId,
      timestamp: Date.now(),
      number: 1,
      payload: validPayload,
    };

    // 1. Valid uncompressed message
    await messageCallback(
      'lgg/test/v1/channel-123',
      Buffer.from(readableEnvelope(JSON.stringify(validEnvelope))),
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(validPayload, 'channel-123', validEnvelope.timestamp);

    listener.mockClear();

    // 2. Ignore own echo message
    const echoEnvelope = { ...validEnvelope, senderClientId: ownClientId };
    await messageCallback(
      'lgg/test/v1/channel-123',
      Buffer.from(readableEnvelope(JSON.stringify(echoEnvelope))),
    );
    expect(listener).not.toHaveBeenCalled();

    // 3. Deduplicate identical payload (already processed validEnvelope in step 1)
    await messageCallback(
      'lgg/test/v1/channel-123',
      Buffer.from(readableEnvelope(JSON.stringify(validEnvelope))),
    );
    expect(listener).not.toHaveBeenCalled();

    // 4. Invalid JSON
    await messageCallback('lgg/test/v1/channel-123', Buffer.from(readableEnvelope('invalid json')));
    expect(listener).not.toHaveBeenCalled();

    // 5. LZString decompressed message
    const compressedEnvelope = {
      ...validEnvelope,
      number: 2, // The next message, else it is dropped as a copy
    };
    const compressedString = `LZ:${LZString.compressToUTF16(JSON.stringify(compressedEnvelope))}`;
    await messageCallback(
      'lgg/test/v1/channel-123',
      Buffer.from(readableEnvelope(compressedString)),
    );
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('manages global listeners and syncSubscribedChannels', async () => {
    const globalListener = vi.fn();
    const unsubGlobal = service.subscribeGlobal(globalListener);

    service.syncSubscribedChannels(['channel-a', 'channel-b']);

    // Subscribe also triggers a connect
    const mockConnect = mqtt.connect as unknown as ReturnType<typeof vi.fn>;
    const mockClient = mockConnect.mock.results[0].value;
    const messageCallback = mockClient.on.mock.calls.find(
      (call: any[]) => call[0] === 'message',
    )?.[1];

    const validEnvelope = {
      version: 1,
      channelId: 'channel-a',
      senderClientId: 'other_client',
      timestamp: Date.now(),
      number: 1,
      payload: { text: 'a' },
    };

    await messageCallback(
      'lgg/test/v1/channel-a',
      Buffer.from(readableEnvelope(JSON.stringify(validEnvelope))),
    );
    expect(globalListener).toHaveBeenCalledWith(
      { text: 'a' },
      'channel-a',
      validEnvelope.timestamp,
    );

    unsubGlobal();

    // Test syncSubscribedChannels removing channels
    service.syncSubscribedChannels(['channel-a']);

    // Test disconnect
    service.disconnect();
    expect(mockClient.end).toHaveBeenCalled();
  });

  it('handles throwing channel listeners gracefully without interrupting global listeners', async () => {
    const buggyChannelListener = vi.fn().mockImplementation(() => {
      throw new Error('Buggy listener failure');
    });
    const goodGlobalListener = vi.fn();

    service.subscribe('channel-err', buggyChannelListener);
    service.subscribeGlobal(goodGlobalListener);

    const mockConnect = mqtt.connect as unknown as ReturnType<typeof vi.fn>;
    const mockClient = mockConnect.mock.results[0].value;
    const messageCallback = mockClient.on.mock.calls.find(
      (call: any[]) => call[0] === 'message',
    )?.[1];

    const envelope = {
      version: 1,
      channelId: 'channel-err',
      senderClientId: 'other_client',
      timestamp: Date.now(),
      number: 1,
      payload: { text: 'error-test' },
    };

    await expect(
      messageCallback(
        'lgg/test/v1/channel-err',
        Buffer.from(readableEnvelope(JSON.stringify(envelope))),
      ),
    ).resolves.not.toThrow();

    expect(buggyChannelListener).toHaveBeenCalled();
    expect(goodGlobalListener).toHaveBeenCalledWith(
      { text: 'error-test' },
      'channel-err',
      envelope.timestamp,
    );
  });

  it('compresses payloads when useCompression is true and payload is large', async () => {
    const compressedService = new MqttMailboxService<{ text: string }>({
      topicPrefix: 'lgg/test/v1',
      useCompression: true,
      keyFor: () => TEST_KEY,
    });

    const mockConnect = mqtt.connect as unknown as ReturnType<typeof vi.fn>;

    const largeText = 'A'.repeat(500);
    await compressedService.publish('channel-comp', { text: largeText });

    const lastResultIndex = mockConnect.mock.results.length - 1;
    const mockClient = mockConnect.mock.results[lastResultIndex].value;
    const publishCall = mockClient.publish.mock.calls.find(
      (call: any[]) => call[0] === 'lgg/test/v1/channel-comp',
    );
    expect(publishCall).toBeDefined();
    expect(readEnvelope(publishCall[1])).toMatch(/^LZ:/);

    compressedService.disconnect();
  });

  it('logs a failed publish with a constant format string', async () => {
    const mockConnect = mqtt.connect as unknown as ReturnType<typeof vi.fn>;
    const failure = new Error('offline');
    const failing = () => ({
      on: vi.fn(),
      once: vi.fn(),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      publish: vi.fn((_t, _p, _o, cb) => cb && cb(failure)),
      end: vi.fn(),
      connected: true,
    });
    // Both default brokers: one that takes the message is enough for `true`.
    mockConnect.mockImplementationOnce(failing).mockImplementationOnce(failing);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // A channel id with format specifiers must not be read as part of the format.
    const ok = await service.publish('room-%s-%d', { text: 'hello' });

    expect(ok).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      '[MqttMailbox:%s] Failed to publish to %s:',
      'lgg/test/v1/',
      'lgg/test/v1/room-%s-%d',
      failure,
    );
    warn.mockRestore();
    service.disconnect();
  });
});
