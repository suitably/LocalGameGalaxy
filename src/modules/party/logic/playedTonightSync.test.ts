import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryTransport } from '../../room-game/roomTransport';
import { songRecipe } from './playedTonight';
import { createPlayedRoom, PLAYED_TTL_MS } from './playedTonightStore';
import { songInputFrom } from './playedTonightCollect';
import { downloadPlayedSong, isFetchableVideoUrl, libraryActionOf } from './playedTonightAcquire';

const NOW = 1_000_000_000_000;
const song = (title: string, addedBy = 'a', addedAt = NOW) =>
  songRecipe({ artist: 'Artist', title }, { addedBy, addedAt });
const titles = (items: ReturnType<ReturnType<typeof createPlayedRoom>['items']>) =>
  items.map((i) => (i.type === 'song' ? i.title : i.id)).sort();

const stored = new Map<string, string>();

beforeEach(() => {
  vi.unstubAllGlobals();
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
  });
});

describe('createPlayedRoom', () => {
  it('gives two hosts the same list', () => {
    const transport = createMemoryTransport();
    // one storage per device in reality; different rooms here would not share the channel
    const a = createPlayedRoom('R', { transport, now: () => NOW });
    const b = createPlayedRoom('R', { transport, now: () => NOW });
    a.add(song('one'));
    b.add(song('two', 'b'));
    expect(titles(a.items())).toEqual(['one', 'two']);
    expect(titles(b.items())).toEqual(['one', 'two']);
  });

  it('answers a list that lacks items with the union, unless it may not', () => {
    const transport = createMemoryTransport();
    const sent: unknown[] = [];
    createPlayedRoom('R', { transport, now: () => NOW }).add(song('one'));
    transport.subscribe('played_R', (m) => sent.push(m));
    transport.publish('played_R', { kind: 'state', items: [song('two', 'b')] });
    expect(sent).toHaveLength(2);

    stored.clear();
    const quiet = createMemoryTransport();
    const room = createPlayedRoom('Q', { transport: quiet, now: () => NOW, answers: () => false });
    room.add(song('one'));
    const heard: unknown[] = [];
    quiet.subscribe('played_Q', (m) => heard.push(m));
    quiet.publish('played_Q', { kind: 'state', items: [] });
    expect(heard).toHaveLength(1);
  });

  it('survives a restart and drops items of an earlier evening', () => {
    const transport = createMemoryTransport();
    createPlayedRoom('R', { transport, now: () => NOW }).add(song('one'));
    expect(createPlayedRoom('R', { transport, now: () => NOW }).items()).toHaveLength(1);
    const later = () => NOW + PLAYED_TTL_MS;
    expect(createPlayedRoom('R', { transport, now: later }).items()).toEqual([]);
  });
});

describe('recipes from the own server', () => {
  it('keeps the download source and drops relative media paths', () => {
    const input = songInputFrom(
      { id: '1', artist: 'A', title: 'T', source: 'server' },
      { video: '/media?path=x&token=secret', karaoke: true, source: { usdbId: '42' } },
    );
    const item = songRecipe(input, { addedAt: NOW, addedBy: 'a' });
    expect(item.sources[0]).toEqual({ type: 'usdb', usdbId: '42' });
    expect(JSON.stringify(item)).not.toContain('secret');
  });
});

describe('add to my library', () => {
  it('passes only YouTube addresses to the server', () => {
    expect(isFetchableVideoUrl('https://www.youtube.com/watch?v=x')).toBe(true);
    expect(isFetchableVideoUrl('https://youtu.be/x')).toBe(true);
    expect(isFetchableVideoUrl('http://192.168.0.1/x')).toBe(false);
    expect(isFetchableVideoUrl('https://youtube.com.evil.example/x')).toBe(false);
  });

  it('has no button for a song without a usable source', () => {
    const item = songRecipe(
      { artist: 'A', title: 'T', karaoke: false, video: 'http://10.0.0.1/v.mp4' },
      { addedAt: NOW, addedBy: 'a' },
    );
    expect(libraryActionOf(item)).toBeNull();
  });

  it('searches USDB when there is no exact id', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      Response.json(
        url.includes('/search')
          ? { songs: [{ usdbId: '7', artist: 'artist', title: 'ONE' }] }
          : url.includes('/status/')
            ? { status: 'done' }
            : { jobIds: ['j'] },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await downloadPlayedSong(song('one'));
    const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)[0].usdbId).toBe('7');
  });

  it('fails when the server cannot fetch any source', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ songs: [] })),
    );
    await expect(downloadPlayedSong(song('one'))).rejects.toThrow();
  });
});
