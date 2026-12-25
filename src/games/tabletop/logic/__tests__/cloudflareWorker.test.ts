import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { isSteamFileHost } from '../../../../../cloudflare/worker';

const assets = { fetch: vi.fn(async () => new Response('app')) };
const env = { ASSETS: assets };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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

  it('logs why Steam or the push service could not be asked (#1747)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = new Error('down');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(down));
    const file = encodeURIComponent('https://cloud-3.steamusercontent.com/ugc/1/2/');
    const steam = await worker.fetch(
      new Request(`https://nexumia.de/api/steam/file?url=${file}`),
      env,
    );
    expect(steam.status).toBe(502);
    expect(log.mock.calls).toEqual([['[steam]', '/api/steam/file', down]]);

    log.mockClear();
    const broken = new Request('https://nexumia.de/api/push/send', { method: 'POST', body: '{}' });
    vi.spyOn(broken, 'text').mockRejectedValue(down);
    const keys = { VAPID_PUBLIC_KEY: 'public', VAPID_PRIVATE_KEY: 'private' };
    expect((await worker.fetch(broken, { ...env, ...keys })).status).toBe(502);
    expect(log.mock.calls).toEqual([['[push]', '/api/push/send', down]]);
  });

  describe('answers with content of users of the allow-listed hosts (#1780)', () => {
    const FILE = '/api/steam/file?url=https%3A%2F%2Fsteamusercontent.com%2Fx';
    const IMAGE = '/api/steam/image?url=https%3A%2F%2Fi.imgur.com%2Fx';
    const get = (path: string, body: BodyInit, type: string) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(body, { headers: { 'Content-Type': type } })),
      );
      return worker.fetch(new Request(`https://nexumia.de${path}`), env);
    };
    /** A body without `Content-Length`, one MiB per chunk. */
    const chunks = (count: number) => {
      let sent = 0;
      return new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent++ < count) controller.enqueue(new Uint8Array(1024 * 1024));
          else controller.close();
        },
      });
    };

    it('never lets a file or an image act as a page of the app', async () => {
      const file = await get(FILE, '<script>1</script>', 'text/html');
      const image = await get(IMAGE, 'png', 'image/PNG; charset=binary');
      expect(file.headers.get('Content-Type')).toBe('application/octet-stream');
      expect(image.headers.get('Content-Type')).toBe('image/png');
      for (const res of [file, image]) {
        expect(res.status).toBe(200);
        expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
        expect(res.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
      }
    });

    it('refuses SVG images', async () => {
      expect((await get(IMAGE, '<svg/>', 'image/svg+xml')).status).toBe(415);
    });

    it('breaks off a body that is longer than the limit without naming its length', async () => {
      const ok = await get(IMAGE, chunks(25), 'image/png');
      expect((await ok.arrayBuffer()).byteLength).toBe(25 * 1024 * 1024);
      await expect((await get(IMAGE, chunks(26), 'image/png')).arrayBuffer()).rejects.toThrow();
      await expect((await get(FILE, chunks(61), 'text/plain')).arrayBuffer()).rejects.toThrow();
    });
  });

  it('serves everything else from the static assets', async () => {
    const res = await worker.fetch(new Request('https://nexumia.de/games/tabletop'), env);
    expect(await res.text()).toBe('app');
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
      await expect(tooLarge.arrayBuffer()).rejects.toThrow('upstream body too large');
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
});
