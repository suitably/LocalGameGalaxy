/**
 * #2291: the server names its images by its tunnel or LAN address, the app uses another one. The
 * server is a stub of `fetch` that answers 403 for files whose name starts with "gone".
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setHelperToken } from '../../../../lib/companion/companionSettings';
import { idbAssetStore } from '../assetCacheStore';
import { prepareGameForServer } from '../serverGameSnapshot';
import type { TabletopGameDefinition } from '../types';

const LOCAL = 'http://localhost:3000';
const HOSTS = ['http://192.168.1.5:3000', 'https://old-name.trycloudflare.com'];

const onHost = (host: string, path: string, token = 'secret') =>
  `${host}/tabletop/media?path=${encodeURIComponent(path)}&token=${token}`;
const image = (value: string) => ({ type: 'token', image: value });
const game = (widgets: Record<string, unknown>) =>
  ({ id: 'my-game', name: 'My Game', widgets }) as unknown as TabletopGameDefinition;
const imageOf = (g: TabletopGameDefinition, id: string) =>
  (g.widgets[id] as unknown as { image: string }).image;

const fetchSpy = vi.fn(async (url: string) =>
  url.includes('gone')
    ? new Response('Access Denied or File Not Found', { status: 403 })
    : new Response(new Uint8Array([1, 2, 3])),
);
beforeEach(() => {
  setHelperToken('mykey');
  fetchSpy.mockClear();
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setHelperToken('');
});

it.each(HOSTS)('loads %s images from the own server with the own key', async (host) => {
  const { game: out, missingImages } = await prepareGameForServer(
    game({ a: image(onHost(host, '/games/x/good.png')) }),
    LOCAL,
  );
  expect(fetchSpy).toHaveBeenCalledExactlyOnceWith(
    onHost(LOCAL, '/games/x/good.png', 'mykey'),
    expect.anything(),
  );
  expect(missingImages).toEqual([]);
  expect(imageOf(out, 'a')).toMatch(/^data:.*AQID$/);
});

it.each(HOSTS)('names a missing %s image and stores no key', async (host) => {
  const { game: out, missingImages } = await prepareGameForServer(
    game({
      a: image(onHost(host, '/games/x/gone pawn.png')),
      b: image(onHost(LOCAL, '/games/x/gone pawn.png', '')),
    }),
    LOCAL,
  );
  expect(missingImages).toEqual(['gone pawn.png']);
  expect(imageOf(out, 'a')).toBe(onHost(LOCAL, '/games/x/gone pawn.png', ''));
  expect(JSON.stringify(out)).not.toMatch(/secret|mykey/);
});

it('stores the copy this device has under the old address', async () => {
  const url = onHost(HOSTS[1], '/games/x/gone.png');
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
  await idbAssetStore.put({ url, status: 'ok', blob, host: 'old', fetchedAt: 1 });
  const { game: out } = await prepareGameForServer(game({ a: image(url) }), LOCAL);
  expect(imageOf(out, 'a')).toBe('data:image/png;base64,AQID');
});

it.each(HOSTS)('unwraps the image proxy of %s', async (host) => {
  const proxied = (url: string) =>
    `${host}/tabletop/proxy-image?url=${encodeURIComponent(url)}&token=secret`;
  const { game: out } = await prepareGameForServer(
    game({
      a: image(proxied('https://imgur.com/x.png')),
      b: image(proxied(onHost(host, '/games/x/good.png'))),
    }),
    LOCAL,
  );
  expect(imageOf(out, 'a')).toBe('https://imgur.com/x.png');
  expect(imageOf(out, 'b')).toMatch(/^data:.*AQID$/);
});
