import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { isSteamFileHost } from '../../../../../cloudflare/worker';

const assets = { fetch: vi.fn(async () => new Response('app')) };
const env = { ASSETS: assets };

afterEach(() => vi.unstubAllGlobals());

describe('Cloudflare worker (Steam Workshop proxy)', () => {
  it('forwards only the workshop id to the Steam details API', async () => {
    const fetchMock = vi.fn(async () => new Response('{"response":{}}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const body = new URLSearchParams({
      itemcount: '1',
      'publishedfileids[0]': '2500271578',
      key: 'x',
    });
    const res = await worker.fetch(
      new Request('https://nexumia.de/api/steam/ISteamRemoteStorage/GetPublishedFileDetails/v1/', {
        method: 'POST',
        body: body.toString(),
      }),
      env,
    );
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/',
    );
    expect(init.body).toBe('itemcount=1&publishedfileids%5B0%5D=2500271578');
  });

  it('rejects ids that are not numbers', async () => {
    const res = await worker.fetch(
      new Request('https://nexumia.de/api/steam/ISteamRemoteStorage/GetPublishedFileDetails/v1/', {
        method: 'POST',
        body: 'publishedfileids%5B0%5D=abc',
      }),
      env,
    );
    expect(res.status).toBe(400);
  });

  it('downloads only from Steam user-content hosts, over https', async () => {
    const fetchMock = vi.fn(async () => new Response('data'));
    vi.stubGlobal('fetch', fetchMock);
    const ok = await worker.fetch(
      new Request(
        'https://nexumia.de/api/steam/file?url=' +
          encodeURIComponent('http://cloud-3.steamusercontent.com/ugc/1/2/'),
      ),
      env,
    );
    expect(ok.status).toBe(200);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
      'https://cloud-3.steamusercontent.com/ugc/1/2/',
    );
    const blocked = await worker.fetch(
      new Request(
        'https://nexumia.de/api/steam/file?url=' + encodeURIComponent('https://evil.example/x'),
      ),
      env,
    );
    expect(blocked.status).toBe(403);
    expect(isSteamFileHost('steamusercontent.com.evil.example')).toBe(false);
  });

  it('proxies images only from allow-listed hosts, over https, image types only (#693)', async () => {
    const image = (url: string) =>
      worker.fetch(
        new Request(`https://nexumia.de/api/steam/image?url=${encodeURIComponent(url)}`),
        env,
      );
    const fetchMock = vi.fn(
      async () => new Response('png', { headers: { 'Content-Type': 'image/png' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const ok = await image('http://i.imgur.com/a.png');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('Content-Type')).toBe('image/png');
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://i.imgur.com/a.png');
    expect((await image('https://cdn.akamaihd.net/a.png')).status).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })),
    );
    expect((await image('https://i.imgur.com/removed.png')).status).toBe(415);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 })),
    );
    expect((await image('https://i.imgur.com/gone.png')).status).toBe(502);
  });

  describe('size limit (#1748)', () => {
    const MB = 1024 * 1024;
    const get = (route: 'file' | 'image') =>
      worker.fetch(
        new Request(
          `https://nexumia.de/api/steam/${route}?url=${encodeURIComponent('https://cloud-3.steamusercontent.com/ugc/1/2/')}`,
        ),
        env,
      );
    /** An answer of `megabytes` without `Content-Length`; counts how much of it was asked for. */
    const chunked = (megabytes: number, type: string) => {
      const sent = { megabytes: 0 };
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent.megabytes === megabytes) return controller.close();
          sent.megabytes += 1;
          controller.enqueue(new Uint8Array(MB));
        },
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(body, { headers: { 'Content-Type': type } })),
      );
      return sent;
    };

    it.each([
      ['file', 60, 'application/octet-stream'],
      ['image', 25, 'image/png'],
    ] as const)('stops a %s after %i MB without a length header', async (route, limit, type) => {
      const sent = chunked(limit + 100, type);
      const tooLarge = await get(route);
      await expect(tooLarge.arrayBuffer()).rejects.toThrow('upstream sent more than');
      expect(sent.megabytes).toBeLessThan(limit + 10);

      chunked(limit, type);
      const allowed = await get(route);
      expect((await allowed.arrayBuffer()).byteLength).toBe(limit * MB);
    });

    it('refuses an announced size at once', async () => {
      const headers = { 'Content-Type': 'image/png', 'Content-Length': String(61 * MB) };
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('x', { headers })),
      );
      expect((await get('file')).status).toBe(413);
      expect((await get('image')).status).toBe(413);
    });

    it('does not pass on an error answer of the file host', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('<html>gone', { status: 404 })),
      );
      const res = await get('file');
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'upstream 404' });
    });
  });

  it('serves everything else from the static assets', async () => {
    const res = await worker.fetch(new Request('https://nexumia.de/games/tabletop'), env);
    expect(await res.text()).toBe('app');
  });
});
