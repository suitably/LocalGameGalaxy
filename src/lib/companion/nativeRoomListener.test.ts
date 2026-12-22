import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ListenerHostLink } from '../webrtc/directLink/listenerHostLink';

type Handler = (event: { connection: string; data?: string }) => void;

const native = vi.hoisted(() => ({ value: true }));
const plugin = vi.hoisted(() => ({
  describe: vi.fn(),
  connect: vi.fn(),
  send: vi.fn(),
  disconnect: vi.fn(),
  addListener: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.value },
  registerPlugin: () => plugin,
}));

import { fetchNativeRoomListener } from './nativeRoomListener';
import { fetchRoomListener } from './roomListenerApi';

const HASH = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const ANSWER = { available: true, udpPort: 47800, certHash: HASH, addresses: ['192.168.1.20'] };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const handlers = new Map<string, Set<Handler>>();
const emit = (event: string, connection: string, data?: unknown) =>
  handlers
    .get(event)
    ?.forEach((handler) =>
      handler({ connection, ...(data === undefined ? {} : { data: JSON.stringify(data) }) }),
    );
const connectionOf = (call: number): string =>
  (plugin.connect.mock.calls[call][0] as { connection: string }).connection;
const sent = () =>
  plugin.send.mock.calls.map(
    ([{ data }]) => JSON.parse((data as string) ?? 'null') as Record<string, unknown>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  native.value = true;
  handlers.clear();
  plugin.describe.mockResolvedValue(ANSWER);
  plugin.connect.mockResolvedValue(undefined);
  plugin.send.mockResolvedValue(undefined);
  plugin.disconnect.mockResolvedValue(undefined);
  plugin.addListener.mockImplementation((event: string, handler: Handler) => {
    const set = handlers.get(event) ?? new Set<Handler>();
    handlers.set(event, set.add(handler));
    return Promise.resolve({ remove: () => Promise.resolve(void set.delete(handler)) });
  });
});

async function startLink() {
  const access = await fetchNativeRoomListener();
  if (!access) throw new Error('no listener');
  const link = new ListenerHostLink({
    controlUrl: access.controlUrl,
    createSocket: access.createSocket,
    admit: (hello) => (hello as { id: string }).id,
    retryMs: [1],
  });
  link.start();
  return link;
}

describe('fetchNativeRoomListener', () => {
  it('gives the join data of the app without starting a connection', async () => {
    const access = await fetchRoomListener(); // no companion server is paired
    expect(access?.join).toEqual({ addresses: ['192.168.1.20'], port: 47800, certHash: HASH });
    expect(plugin.connect).not.toHaveBeenCalled();
  });

  it('is null in a browser without asking the plugin', async () => {
    native.value = false;
    expect(await fetchNativeRoomListener()).toBeNull();
    expect(plugin.describe).not.toHaveBeenCalled();
  });

  it.each([
    ['the listener does not start', { available: false }],
    ['the device is offline', { ...ANSWER, addresses: [] }],
  ])('is null when %s', async (_, answer) => {
    plugin.describe.mockResolvedValue(answer);
    expect(await fetchNativeRoomListener()).toBeNull();
  });

  it('is null in an app without the plugin', async () => {
    plugin.describe.mockRejectedValue(new Error('not implemented'));
    expect(await fetchNativeRoomListener()).toBeNull();
  });
});

describe('host link over the plugin', () => {
  it('admits a guest and exchanges messages', async () => {
    const link = await startLink();
    const messages = vi.fn();
    link.on('message', messages);
    await settle();
    expect(link.state).toBe('open');
    emit('frame', connectionOf(0), { t: 'roster', ids: [] });
    emit('frame', connectionOf(0), { t: 'hello', peer: 3, data: '{"id":"anna"}' });
    await settle();
    expect(sent()).toEqual([{ t: 'admit', peer: 3, id: 'anna' }]);
    emit('frame', connectionOf(0), { t: 'msg', from: 'anna', data: '{"move":7}' });
    expect(messages).toHaveBeenCalledWith('anna', { move: 7 });
    link.broadcast({ hi: 1 });
    expect(sent()[1]).toMatchObject({ t: 'send', data: '{"hi":1}' });
    link.dispose();
  });

  it('answers a hello that arrives before connect has resolved', async () => {
    plugin.connect.mockReturnValue(new Promise(() => undefined));
    const link = await startLink();
    emit('frame', connectionOf(0), { t: 'hello', peer: 1, data: '{"id":"ben"}' });
    await settle();
    expect(sent()).toEqual([{ t: 'admit', peer: 1, id: 'ben' }]);
    link.dispose();
  });

  it('connects again when the listener ended and ignores the old connection', async () => {
    const link = await startLink();
    await settle();
    emit('closed', connectionOf(0));
    await vi.waitFor(() => expect(link.state).toBe('open'));
    expect(connectionOf(1)).not.toBe(connectionOf(0));
    emit('closed', connectionOf(0));
    emit('frame', connectionOf(0), { t: 'roster', ids: ['old'] });
    expect(link.state).toBe('open');
    expect(link.getConnectedPeers()).toEqual([]);
    link.dispose();
  });

  it('tries again when the app cannot connect', async () => {
    plugin.connect.mockRejectedValueOnce(new Error('port in use'));
    const link = await startLink();
    await vi.waitFor(() => expect(link.state).toBe('open'));
    expect(plugin.connect).toHaveBeenCalledTimes(2);
    link.dispose();
  });

  it('stops the listener and removes its handlers when the room is left', async () => {
    const link = await startLink();
    await settle();
    link.dispose();
    await settle();
    expect(plugin.disconnect).toHaveBeenCalledWith({ connection: connectionOf(0) });
    expect([...handlers.values()].map((set) => set.size)).toEqual([0, 0]);
  });
});
