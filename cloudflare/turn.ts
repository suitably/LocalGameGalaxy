/**
 * TURN credentials for the app [ID: CF-TURN]
 *
 * `GET /api/turn` asks Cloudflare Realtime TURN for short-lived ICE servers and returns only the
 * entries that carry credentials: `{ iceServers: [{ urls, username, credential }], expiresAt }`.
 * `expiresAt` is a millisecond epoch timestamp (now + TTL). Needs the worker secrets
 * `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` (docs/tech/deployment.md); without them: 503.
 * Upstream failure: 502. At most 30 requests per minute and client (binding `TURN_RATE_LIMITER` in
 * wrangler.jsonc), else 429: every credential lets its holder use the relay, which is paid per GB.
 * Stores nothing.
 */
interface RateLimiter {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

export interface TurnEnv {
  /** Missing in deployments without the binding; the route then has no limit. */
  TURN_RATE_LIMITER?: RateLimiter;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

/** Longer than the app's refresh window (`REFRESH_BEFORE_EXPIRY_MS` in `lib/webrtc/turnRelay.ts`). */
export const TURN_TTL_SECONDS = 4 * 60 * 60;

interface IceServerEntry {
  urls: string[];
  username?: string;
  credential?: string;
}

const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers });

const hasCredentials = (e: IceServerEntry): boolean =>
  Array.isArray(e?.urls) && typeof e.username === 'string' && typeof e.credential === 'string';

/** The client's address; for IPv6 its /64, as one connection owns all addresses in it. */
function clientKey(request: Request): string {
  const address = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!address.includes(':')) return address;
  const groups = address.split('::')[0].split(':');
  return [...groups, '0', '0', '0', '0'].slice(0, 4).join(':');
}

export async function handleTurn(request: Request, env: TurnEnv): Promise<Response> {
  if (request.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, OPTIONS' },
    });
  if (request.method !== 'GET') return reply(405, { error: 'method not allowed' });
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN)
    return reply(503, { error: 'turn not configured' });
  try {
    const allowed = await env.TURN_RATE_LIMITER?.limit({ key: clientKey(request) });
    if (allowed && !allowed.success) return reply(429, { error: 'too many requests' });
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
      },
    );
    if (!res.ok) return reply(502, { error: `upstream ${res.status}` });
    const data = (await res.json()) as { iceServers?: IceServerEntry[] };
    const iceServers = (data.iceServers ?? []).filter(hasCredentials);
    if (iceServers.length === 0) return reply(502, { error: 'upstream returned no relay' });
    return reply(200, { iceServers, expiresAt: Date.now() + TURN_TTL_SECONDS * 1000 });
  } catch (err) {
    console.error('[turn]', err);
    return reply(502, { error: 'turn service unreachable' });
  }
}
