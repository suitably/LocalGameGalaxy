/**
 * Cloudflare Worker in front of the static app [ID: CF-APP-WORKER]
 *
 * Only `/api/steam/*`, `/api/push/*`, `/api/turn` and `/api/drawpot*` reach this code (`run_worker_first` in
 * wrangler.jsonc); every other request is served from the static assets. `/api/push/*` is the
 * stateless Web Push sender (`webPushSend.ts`). `/api/drawpot*` is the draw pot (Lostopf) API
 * (`drawPot/routes.ts`), the only part that stores data (one Durable Object per pot). The Steam part exists because Steam's Web API sends no CORS
 * headers, so the browser cannot ask Steam for Workshop details itself:
 *
 * - POST /api/steam/ISteamRemoteStorage/GetPublishedFileDetails/v1/ → Steam Web API (same path
 *   as the Vite dev proxy), only `itemcount` + one `publishedfileids[0]`.
 * - GET /api/steam/file?url=… → a Workshop file from Steam's user-content CDN (allow-listed
 *   hosts, size-limited), for browsers that cannot fetch it directly. Always a plain download type.
 * - GET /api/steam/image?url=… → an image of an imported game from an allow-listed image host
 *   (Steam CDN, imgur), only raster image types, size-limited — the fallback when the browser cannot load
 *   it directly (no CORS). The browser caches it per device (#693, TTS plan D2/D3).
 *
 * `GET /api/turn` hands out short-lived Cloudflare TURN credentials (`turn.ts`, secrets
 * `TURN_KEY_ID` / `TURN_KEY_API_TOKEN`). Steam, push and TURN store nothing. Web Push needs the secrets `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
 */
import { handlePush, type PushEnv } from './webPushSend';
import { handleDrawPot, type DrawPotEnv } from './drawPot/routes';
import { handleTurn, type TurnEnv } from './turn';

// Durable Object classes must be exported by the worker's main module (wrangler.jsonc).
export { DrawPotObject } from './drawPot/routes';

interface Env extends PushEnv, DrawPotEnv, TurnEnv {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

const STEAM_DETAILS_PATH = '/api/steam/ISteamRemoteStorage/GetPublishedFileDetails/v1/';
const STEAM_DETAILS_URL =
  'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/';
const MAX_FILE_BYTES = 60 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

/** Steam's user-content CDN hosts (Workshop save files). */
export function isSteamFileHost(hostname: string): boolean {
  return (
    hostname === 'steamusercontent-a.akamaihd.net' ||
    hostname === 'steamusercontent.com' ||
    hostname.endsWith('.steamusercontent.com')
  );
}

/**
 * Image hosts the Worker proxies. Mirrors `PROXY_IMAGE_DOMAINS` in
 * `src/games/tabletop/logic/assetCache.ts` and the companion's `routes/workshop.ts`.
 */
const IMAGE_DOMAINS = [
  'steamusercontent.com',
  'steamcommunity.com',
  'steamusercontent-a.akamaihd.net',
  'steamuserimages-a.akamaihd.net',
  'imgur.com',
];

export function isProxyImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return IMAGE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Raster types only: an SVG can hold scripts, which would run on the app's origin. */
const IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/avif',
]);

/** Users upload what these hosts serve: opened as a page, it must not act as the app. */
const UPSTREAM_CONTENT_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
};

/** Passes `body` on and breaks it off with an error once it is longer than `maxBytes`. */
function limitBytes(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): ReadableStream<Uint8Array> | null {
  let bytes = 0;
  return (
    body?.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          bytes += chunk.byteLength;
          if (bytes > maxBytes) controller.error(new Error('upstream body too large'));
          else controller.enqueue(chunk);
        },
      }),
    ) ?? null
  );
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function workshopDetails(request: Request): Promise<Response> {
  const form = new URLSearchParams(await request.text());
  const id = form.get('publishedfileids[0]') || '';
  if (!/^\d{1,20}$/.test(id)) return json(400, { error: 'invalid workshop id' });
  const body = new URLSearchParams({ itemcount: '1', 'publishedfileids[0]': id });
  const res = await fetch(STEAM_DETAILS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  return new Response(res.body, {
    status: res.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}

async function workshopFile(url: URL): Promise<Response> {
  let target: URL;
  try {
    target = new URL(url.searchParams.get('url') || '');
  } catch {
    return json(400, { error: 'invalid url' });
  }
  if (target.protocol !== 'https:' && target.protocol !== 'http:')
    return json(400, { error: 'invalid url' });
  if (!isSteamFileHost(target.hostname)) return json(403, { error: 'host not allowed' });
  target.protocol = 'https:';
  const res = await fetch(target.toString());
  if (!res.ok) return json(502, { error: `upstream ${res.status}` });
  const length = Number(res.headers.get('Content-Length') || 0);
  if (length > MAX_FILE_BYTES) return json(413, { error: 'file too large' });
  return new Response(limitBytes(res.body, MAX_FILE_BYTES), {
    status: res.status,
    headers: { ...UPSTREAM_CONTENT_HEADERS, 'Content-Type': 'application/octet-stream' },
  });
}

async function proxyImage(url: URL): Promise<Response> {
  let target: URL;
  try {
    target = new URL(url.searchParams.get('url') || '');
  } catch {
    return json(400, { error: 'invalid url' });
  }
  if (target.protocol !== 'https:' && target.protocol !== 'http:')
    return json(400, { error: 'invalid url' });
  if (!isProxyImageHost(target.hostname)) return json(403, { error: 'host not allowed' });
  target.protocol = 'https:';
  const res = await fetch(target.toString());
  if (!res.ok) return json(502, { error: `upstream ${res.status}` });
  const type = (res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES.has(type)) return json(415, { error: 'not an image' });
  const length = Number(res.headers.get('Content-Length') || 0);
  if (length > MAX_IMAGE_BYTES) return json(413, { error: 'image too large' });
  return new Response(limitBytes(res.body, MAX_IMAGE_BYTES), {
    status: 200,
    headers: {
      ...UPSTREAM_CONTENT_HEADERS,
      'Content-Type': type,
      'Cache-Control': 'public, max-age=604800',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/drawpot' || url.pathname.startsWith('/api/drawpot/'))
      return handleDrawPot(request, env);
    if (url.pathname === '/api/turn') return handleTurn(request, env);
    if (url.pathname.startsWith('/api/push/')) {
      try {
        return await handlePush(request, env);
      } catch (err) {
        console.error('[push]', url.pathname, err);
        return json(502, { error: 'push service unreachable' });
      }
    }
    try {
      if (url.pathname === STEAM_DETAILS_PATH && request.method === 'POST')
        return await workshopDetails(request);
      if (url.pathname === '/api/steam/file' && request.method === 'GET')
        return await workshopFile(url);
      if (url.pathname === '/api/steam/image' && request.method === 'GET')
        return await proxyImage(url);
    } catch (err) {
      // Path only: the query names the file somebody imports.
      console.error('[steam]', url.pathname, err);
      return json(502, { error: 'steam unreachable' });
    }
    if (url.pathname.startsWith('/api/steam/')) return json(404, { error: 'not found' });
    return env.ASSETS.fetch(request);
  },
};
