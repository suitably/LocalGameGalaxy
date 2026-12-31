import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_CHARS } from '../qrLink/chunking';
import { ListenerHostLink, type SocketLike } from './listenerHostLink';

type Listener = (event: Event) => void;

class FakeSocket implements SocketLike {
  readonly sent: Record<string, unknown>[] = [];
  closed = false;
  bufferedAmount = 0;
  private readonly listeners = new Map<string, Listener[]>();
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.closed = true;
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  emit(type: string, data?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({
        type,
        data: data === undefined ? undefined : JSON.stringify(data),
      } as unknown as Event);
    }
  }
}

function hostSetup() {
  const sockets: FakeSocket[] = [];
  const link = new ListenerHostLink({
    controlUrl: 'ws://127.0.0.1:41234/host?token=t',
    retryMs: [100],
    admit: (hello) =>
      typeof hello === 'object' &&
      hello !== null &&
      'id' in hello &&
      'key' in hello &&
      hello.key === 'k'
        ? String(hello.id)
        : null,
    createSocket: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
  });
  const messages: [string, unknown][] = [];
  const peerEvents: [string, boolean][] = [];
  link.on('message', (peerId, data) => messages.push([peerId, data]));
  link.on('peer', (peerId, connected) => peerEvents.push([peerId, connected]));
  link.start();
  sockets[0].emit('open');
  return { link, sockets, messages, peerEvents };
}

/** Lets the (async) admission decisions finish. */
const settle = () => vi.advanceTimersByTimeAsync(0);

const hello = (peer: number, body: unknown) => ({ t: 'hello', peer, data: JSON.stringify(body) });

describe('ListenerHostLink', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('admits a guest with the right hello and rejects others', async () => {
    const { link, sockets, peerEvents } = hostSetup();
    sockets[0].emit('message', { t: 'roster', ids: [] });
    sockets[0].emit('message', hello(1, { id: 'anna', key: 'k' }));
    sockets[0].emit('message', hello(2, { id: 'eve', key: 'wrong' }));
    sockets[0].emit('message', { t: 'hello', peer: 3, data: 'not json' });
    await settle();
    expect(sockets[0].sent).toEqual([
      { t: 'admit', peer: 1, id: 'anna' },
      { t: 'drop', peer: 2 },
      { t: 'drop', peer: 3 },
    ]);
    expect(link.getConnectedPeers()).toEqual([{ peerId: 'anna', deviceId: 'anna' }]);
    expect(peerEvents).toEqual([['anna', true]]);
  });

  it('delivers guest messages, also in several frames, and reports a guest that left', async () => {
    const { link, sockets, messages, peerEvents } = hostSetup();
    sockets[0].emit('message', hello(1, { id: 'anna', key: 'k' }));
    await settle();
    sockets[0].emit('message', { t: 'msg', from: 'anna', data: '{"move":7}' });
    sockets[0].emit('message', { t: 'msg', from: 'nobody', data: '{"move":8}' });
    const text = JSON.stringify({ big: 'y'.repeat(CHUNK_CHARS + 5) });
    sockets[0].emit('message', {
      t: 'msg',
      from: 'anna',
      data: `#a:0:2:${text.slice(0, CHUNK_CHARS)}`,
    });
    sockets[0].emit('message', {
      t: 'msg',
      from: 'anna',
      data: `#a:1:2:${text.slice(CHUNK_CHARS)}`,
    });
    expect(messages).toEqual([
      ['anna', { move: 7 }],
      ['anna', JSON.parse(text)],
    ]);
    sockets[0].emit('message', { t: 'left', id: 'anna' });
    expect(link.getConnectedPeers()).toEqual([]);
    expect(peerEvents).toEqual([
      ['anna', true],
      ['anna', false],
    ]);
  });

  it('sends to one guest or to all, large messages in frames', async () => {
    const { link, sockets } = hostSetup();
    sockets[0].emit('message', hello(1, { id: 'anna', key: 'k' }));
    sockets[0].emit('message', hello(2, { id: 'ben', key: 'k' }));
    await settle();
    sockets[0].sent.length = 0;
    link.sendToPeer('ben', { n: 1 });
    link.sendToPeer('nobody', { n: 2 });
    sockets[0].bufferedAmount = 9;
    expect(link.bufferedAmount('ben')).toBe(9);
    expect(link.bufferedAmount('nobody')).toBeNull();
    link.broadcast({ n: 3 });
    expect(sockets[0].sent).toEqual([
      { t: 'send', to: ['ben'], data: '{"n":1}' },
      { t: 'send', data: '{"n":3}' },
    ]);
    sockets[0].sent.length = 0;
    link.broadcast({ big: 'z'.repeat(CHUNK_CHARS * 2) });
    expect(sockets[0].sent).toHaveLength(3);
    expect(String(sockets[0].sent[0].data)).toMatch(/^#[a-z0-9]+:0:3:/);
  });

  it('reconnects and takes the roster as the truth', async () => {
    const { link, sockets, peerEvents } = hostSetup();
    sockets[0].emit('message', hello(1, { id: 'anna', key: 'k' }));
    sockets[0].emit('message', hello(2, { id: 'ben', key: 'k' }));
    await settle();
    sockets[0].emit('close');
    expect(link.state).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(sockets).toHaveLength(2);
    sockets[1].emit('open');
    peerEvents.length = 0;
    sockets[1].emit('message', { t: 'roster', ids: ['anna', 'cleo'] });
    expect(link.getConnectedPeers().map((peer) => peer.peerId)).toEqual(['anna', 'cleo']);
    expect(peerEvents).toEqual([
      ['ben', false],
      ['anna', true],
      ['cleo', true],
    ]);
  });

  it('tells once per outage that it is back, after the guests (#2162)', async () => {
    const { link, sockets, peerEvents } = hostSetup();
    const guestsWhenBack: number[] = [];
    link.onBack(() => guestsWhenBack.push(peerEvents.length));
    sockets[0].emit('message', { t: 'roster', ids: ['anna'] });
    sockets[0].emit('message', { t: 'roster', ids: ['anna'] });
    expect(guestsWhenBack).toEqual([]);

    // Two failures in a row are one outage.
    sockets[0].emit('close');
    await vi.advanceTimersByTimeAsync(100);
    sockets[1].emit('error');
    await vi.advanceTimersByTimeAsync(100);
    sockets[2].emit('open');
    peerEvents.length = 0;
    expect(guestsWhenBack).toEqual([]);
    sockets[2].emit('message', { t: 'roster', ids: ['anna'] });
    sockets[2].emit('message', { t: 'roster', ids: ['anna'] });
    expect(guestsWhenBack).toEqual([1]);
  });

  it('announces a guest again when it reconnects under the same id', async () => {
    const { sockets, peerEvents } = hostSetup();
    sockets[0].emit('message', hello(1, { id: 'anna', key: 'k' }));
    sockets[0].emit('message', hello(4, { id: 'anna', key: 'k' }));
    await settle();
    expect(peerEvents).toEqual([
      ['anna', true],
      ['anna', true],
    ]);
  });

  describe('when the listener restarted with a new control URL (#1774)', () => {
    const [OLD, NEW] = ['ws://127.0.0.1:1/host?token=old', 'ws://127.0.0.1:2/host?token=new'];

    /** Only the new address answers. */
    const restarted = (findControlUrl: () => Promise<string | null>) => {
      const urls: string[] = [];
      const link = new ListenerHostLink({
        controlUrl: OLD,
        retryMs: [100],
        admit: () => null,
        findControlUrl,
        createSocket: (url) => {
          urls.push(url);
          const socket = new FakeSocket();
          setTimeout(() => socket.emit(url === NEW ? 'open' : 'error'), 0);
          return socket;
        },
      });
      link.start();
      return { link, urls };
    };

    it('asks for it after three failures and connects there', async () => {
      const find = vi.fn(() => Promise.resolve(NEW));
      const { link, urls } = restarted(find);
      await vi.advanceTimersByTimeAsync(1000);
      expect(urls).toEqual([OLD, OLD, OLD, NEW]);
      expect(link.state).toBe('open');
      expect(find).toHaveBeenCalledOnce();
    });

    it('goes on with the known one while nobody answers', async () => {
      const find = vi
        .fn(() => Promise.resolve<string | null>(NEW))
        .mockImplementationOnce(() => Promise.reject(new Error('server down')))
        .mockResolvedValueOnce(null);
      const { link, urls } = restarted(find);
      await vi.advanceTimersByTimeAsync(1000);
      expect(urls).toEqual([OLD, OLD, OLD, OLD, OLD, NEW]);
      expect(link.state).toBe('open');
    });
  });

  it('stops on dispose()', async () => {
    const { link, sockets } = hostSetup();
    link.dispose();
    expect(sockets[0].closed).toBe(true);
    sockets[0].emit('close');
    await vi.advanceTimersByTimeAsync(1000);
    expect(sockets).toHaveLength(1);
    expect(link.state).toBe('closed');
  });
});
