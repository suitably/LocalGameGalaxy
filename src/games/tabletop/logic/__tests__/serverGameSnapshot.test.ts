import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setHelperToken } from '../../../../lib/companion/companionSettings';
import { SILENCE_LIMIT_MS } from '../../../../lib/companion/companionRequest';
import { silentServer } from '../../../../lib/companion/testing/silentServer';
import { idbAssetStore } from '../assetCacheStore';
import { blobToDataUrl, classifyAssetUrl, prepareGameForServer } from '../serverGameSnapshot';
import {
  isNativeGameDefinition,
  parseServerGame,
  storeWorkshopGameOnServer,
} from '../tabletopServerApi';
import type { TabletopGameDefinition } from '../types';

const BASE = 'http://192.168.1.5:3000';

const game = (widgets: Record<string, unknown>, assetFiles?: Record<string, string>) =>
  ({
    id: 'my-game',
    name: 'My Game',
    version: '1.0.0',
    minPlayers: 1,
    maxPlayers: 4,
    supportedModes: ['solo'],
    table: { width: 1600, height: 1000 },
    widgets,
    assetFiles,
  }) as unknown as TabletopGameDefinition;

describe('classifyAssetUrl', () => {
  it('inlines device-only and token URLs, unwraps the image proxy, keeps the rest', () => {
    expect(classifyAssetUrl('blob:http://x/abc', BASE)).toBe('inline');
    expect(classifyAssetUrl(`${BASE}/tabletop/media?path=%2Fa.png&token=t`, BASE)).toBe('inline');
    expect(classifyAssetUrl(`${BASE}/tabletop/proxy-image?url=x&token=t`, BASE)).toBe('unproxy');
    expect(classifyAssetUrl('https://steamusercontent.com/a.png', BASE)).toBeNull();
    expect(classifyAssetUrl('data:image/png;base64,AA==', BASE)).toBeNull();
  });
});

describe('prepareGameForServer', () => {
  it('replaces local and token URLs everywhere and fetches each image once', async () => {
    const media = `${BASE}/tabletop/media?path=%2Fcard.png&token=secret`;
    const fetchAsset = vi.fn(
      async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
    );
    const { game: out } = await prepareGameForServer(
      game(
        {
          a: { type: 'card', image: media, faces: [media, 'blob:http://x/1'] },
          b: {
            type: 'token',
            image: `${BASE}/tabletop/proxy-image?url=${encodeURIComponent('https://imgur.com/x.png')}&token=secret`,
          },
        },
        { 'card.png': media, 'logo.png': 'data:image/png;base64,AA==' },
      ),
      `${BASE}/`,
      fetchAsset,
    );
    const json = JSON.stringify(out);
    expect(json).not.toContain('secret');
    expect(json).not.toContain('blob:');
    expect(fetchAsset).toHaveBeenCalledTimes(2);
    const a = out.widgets.a as unknown as { image: string; faces: string[] };
    expect(a.image).toBe('data:image/png;base64,AQID');
    expect(a.faces[0]).toBe(a.image);
    expect((out.widgets.b as unknown as { image: string }).image).toBe('https://imgur.com/x.png');
    expect(out.assetFiles).toEqual({ 'logo.png': 'data:image/png;base64,AA==' });
  });

  it('keeps remote images of imported games remote (per-device cache, #693)', async () => {
    const fetchAsset = vi.fn(async () => new Blob(['x']));
    const remote = 'https://i.imgur.com/elfenland.png';
    const { game: out } = await prepareGameForServer(
      game({ t: { type: 'token', image: remote } }),
      BASE,
      fetchAsset,
    );
    expect(fetchAsset).not.toHaveBeenCalled();
    expect((out.widgets.t as unknown as { image: string }).image).toBe(remote);
  });

  it('marks copies of imported third-party games private to the companion (D4)', async () => {
    const fetchAsset = vi.fn(async () => new Blob(['x']));
    const imported = { ...game({}), format: 'tts-workshop' } as TabletopGameDefinition;
    expect((await prepareGameForServer(imported, BASE, fetchAsset)).game.companionPrivate).toBe(
      true,
    );
    const { game: own } = await prepareGameForServer(game({}), BASE, fetchAsset);
    expect(own.companionPrivate).toBeUndefined();
  });

  it('encodes large images in chunks', async () => {
    const big = new Blob([new Uint8Array(100_000).fill(65)], { type: 'image/webp' });
    const url = await blobToDataUrl(big);
    expect(url.startsWith('data:image/webp;base64,QUFB')).toBe(true);
  });
});

describe('images that cannot be loaded (#2268)', () => {
  const media = (path: string, token = 'secret') =>
    `${BASE}/tabletop/media?path=${encodeURIComponent(path)}&token=${token}`;
  const image = (value: string, label?: string) => ({ type: 'token', image: value, label });
  const imageOf = (g: TabletopGameDefinition, id: string) =>
    (g.widgets[id] as unknown as { image: string }).image;
  /** The real loader with a server that answers `failing` with that status. */
  const serve = (failing: number | Error) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (!String(input).includes('gone')) return new Response(new Uint8Array([1, 2, 3]));
      if (failing instanceof Error) throw failing;
      return new Response('Access Denied or File Not Found', { status: failing });
    });
  afterEach(() => {
    vi.restoreAllMocks();
    setHelperToken('');
    globalThis.indexedDB = new IDBFactory();
  });

  // the server says 403 for a file that is gone (`serveMedia`), and 401 for a wrong key
  it.each([403, 404, 410])('leaves out a file the server no longer has (%i)', async (status) => {
    serve(status);
    const { game: out, missingImages } = await prepareGameForServer(
      game({
        a: image(media('/games/x/good.png')),
        b: image(media('/games/x/gone ace.png')),
        c: image(media('/games/x/gone ace.png')),
      }),
      BASE,
    );
    expect(missingImages).toEqual(['gone ace.png']);
    expect(imageOf(out, 'a')).toMatch(/^data:.*AQID$/);
    expect(JSON.stringify(out)).not.toContain('secret');
    expect(imageOf(out, 'b')).toBe(media('/games/x/gone ace.png', ''));
    expect(imageOf(out, 'c')).toBe(imageOf(out, 'b'));
  });

  it('leaves out a dead blob: address and names the piece it belongs to', async () => {
    serve(new TypeError('Failed to fetch'));
    const { game: out, missingImages } = await prepareGameForServer(
      game({ a: image('blob:http://x/gone', 'Red pawn'), b: image('blob:http://x/gone2') }),
      BASE,
    );
    expect(missingImages).toEqual(['Red pawn', '']);
    expect(JSON.stringify(out)).not.toContain('blob:');
  });

  it('asks with the own token for an image that an earlier save left out', async () => {
    setHelperToken('my key');
    const left = game({ a: image(media('/games/x/gone.png', '')) });
    const fetchSpy = serve(403);
    const still = await prepareGameForServer(left, BASE);
    expect(fetchSpy).toHaveBeenCalledWith(
      media('/games/x/gone.png', 'my%20key'),
      expect.anything(),
    );
    expect(still.missingImages).toEqual(['gone.png']);
    expect(imageOf(still.game, 'a')).toBe(media('/games/x/gone.png', ''));

    fetchSpy.mockImplementation(async () => new Response(new Uint8Array([1, 2, 3])));
    const back = await prepareGameForServer(left, BASE);
    expect(back.missingImages).toEqual([]);
    expect(imageOf(back.game, 'a')).toMatch(/^data:.*AQID$/);
  });

  it('stores the copy this device still has of a file that is gone', async () => {
    serve(403);
    const url = media('/games/x/gone.png');
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    await idbAssetStore.put({ url, status: 'ok', blob, host: '192.168.1.5', fetchedAt: 1 });
    const { game: out, missingImages } = await prepareGameForServer(game({ a: image(url) }), BASE);
    expect(missingImages).toEqual([]);
    expect(imageOf(out, 'a')).toBe('data:image/png;base64,AQID');
  });

  it.each([401, 500])('stops and names the image when the server refuses (%i)', async (status) => {
    serve(status);
    await expect(
      prepareGameForServer(game({ a: image(media('C:\\games\\gone.png')) }), BASE),
    ).rejects.toMatchObject({ code: 'image_http', detail: String(status), fileName: 'gone.png' });
  });

  it('stops when the server does not answer', async () => {
    serve(new TypeError('Failed to fetch'));
    await expect(
      prepareGameForServer(game({ a: image(media('/games/x/gone.png')) }), BASE),
    ).rejects.toThrow('Failed to fetch');
  });

  it('shows the image again once the server has the file back', async () => {
    const raw = JSON.stringify(game({ a: image(media('/games/x/gone.png', '')) }));
    const current = media('/games/x/gone.png', 'mine');
    expect(imageOf(await parseServerGame('g', raw, { 'gone.png': current }), 'a')).toBe(current);
  });
});

describe('parseServerGame', () => {
  it('loads games saved by the app as they are, keyed by the server id', async () => {
    const raw = JSON.stringify(game({ c1: { id: 'c1', type: 'card', x: 10, y: 20 } }));
    expect(isNativeGameDefinition(JSON.parse(raw))).toBe(true);
    const loaded = await parseServerGame('abc123', raw, {});
    expect(loaded.id).toBe('abc123');
    expect(loaded.name).toBe('My Game');
    expect(loaded.widgets.c1.x).toBe(10);
  });

  it('keeps the third-party marks of a private companion copy', async () => {
    const raw = JSON.stringify({ ...game({}), format: 'tts-workshop', companionPrivate: true });
    const loaded = await parseServerGame('p1', raw, {});
    expect(loaded.format).toBe('tts-workshop');
    expect(loaded.companionPrivate).toBe(true);
  });

  it.each([
    ['PCIO', { name: 'My Game', widgets: { d1: { type: 'deck', cardTypes: { A: {} } } } }],
    ['VirtualTabletop', { _meta: { info: { name: 'My Game' } }, d1: { type: 'deck', deck: 'x' } }],
    ['Tabletop Simulator', { SaveName: 'My Game', ObjectStates: [] }],
  ])('keys an imported %s game by the server id too (#1329)', async (_format, file) => {
    expect(isNativeGameDefinition(file)).toBe(false);
    const loaded = await parseServerGame('abc123', JSON.stringify(file), {});
    expect(loaded).toMatchObject({ id: 'abc123', legacyId: 'my-game', name: 'My Game' });
    // a session, an offline copy and a server template keep the old id
    const again = await parseServerGame('abc123', JSON.stringify(loaded), {});
    expect(again).toMatchObject({ id: 'abc123', legacyId: 'my-game' });
  });
});

describe('storeWorkshopGameOnServer (#702)', () => {
  it('posts the private companion copy to the Workshop import route', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ id: 'srv1', name: 'My Game', private: true }));
    const imported = { ...game({}), format: 'tts-workshop' } as TabletopGameDefinition;
    const entry = await storeWorkshopGameOnServer('123', imported);
    expect(entry.id).toBe('srv1');
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/tabletop\/workshop\/123\/import$/);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body)).game.companionPrivate).toBe(true);
    fetchSpy.mockRestore();
  });
});

describe('a table with many images (#2290)', () => {
  const COUNT = 30;
  const images = Object.fromEntries(
    Array.from({ length: COUNT }, (_, i) => [
      `w${i}`,
      { type: 'token', image: `${BASE}/tabletop/media?path=%2F${i}.png&token=t` },
    ]),
  );
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('stops when the server never answers, and asks for no further image', async () => {
    const server = silentServer();
    vi.stubGlobal('fetch', server);
    const save = expect(prepareGameForServer(game(images), BASE)).rejects.toThrow(
      'API Request Timeout',
    );
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS);
    await save;
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS);
    expect(server).toHaveBeenCalledTimes(4);
  });

  it('is saved over a slow connection, on which a browser loads six files at a time', async () => {
    let open = 0;
    const queue: (() => void)[] = [];
    const slowly = async () => {
      if (open === 6) await new Promise<void>((resolve) => queue.push(resolve));
      else open += 1;
      await new Promise((resolve) => setTimeout(resolve, SILENCE_LIMIT_MS / 2));
      const next = queue.shift();
      if (next) next();
      else open -= 1;
      return new Response(new Uint8Array([1, 2, 3]));
    };
    // as `fetch`: a request that is given up while it waits for a connection rejects
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((url, init) => Promise.race([slowly(), silentServer()(url, init)])),
    );
    const saved = prepareGameForServer(game(images), BASE);
    saved.catch(() => {});
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS * COUNT);
    const { game: out, missingImages } = await saved;
    expect(missingImages).toEqual([]);
    expect(JSON.stringify(out).match(/base64,AQID/g)).toHaveLength(COUNT);
  });
});
