/** The app's worker and the push relay people deploy themselves send the same Web Push (#2601). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handlePush } from '../../../cloudflare/webPushSend';
import relay, { type Env } from '../../../server/cloudflare-push-relay/worker';
import { decrypt, makeReceiver, makeVapid, readVapidHeader } from './webPush.testUtils';

const SITE = 'https://nexumia.de';
const NTFY = 'https://ntfy.example';
type Vapid = Awaited<ReturnType<typeof makeVapid>>;
type Target = Awaited<ReturnType<typeof makeReceiver>>['target'];

const sent = vi.fn(async (url: string, init: RequestInit) => {
  void init;
  return new Response(null, { status: new URL(url).origin === NTFY ? 200 : 201 });
});

const post = (path: string, body: unknown) =>
  new Request(`${SITE}${path}`, { method: 'POST', body: JSON.stringify(body) });
const secrets = ({ keys }: Vapid) => ({
  VAPID_PUBLIC_KEY: keys.publicKey,
  VAPID_PRIVATE_KEY: keys.privateKey,
  VAPID_SUBJECT: keys.subject,
});

/** Each sender called the way a device calls it; resolves to whether it took the subscription. */
const senders = {
  app: async (vapid: Vapid, subscription: Target) => {
    const body = { subscription, title: 'GuessArt', body: 'Your turn' };
    return (await handlePush(post('/api/push/send', body), secrets(vapid))).ok;
  },
  relay: async (vapid: Vapid, subscription: Target) => {
    const env: Env = { ...secrets(vapid), NTFY_SERVER: NTFY };
    const player = { gameId: 'senders', playerId: 'ben' };
    if (!(await relay.fetch(post('/subscribe', { ...player, subscription }), env)).ok) return false;
    const message = { gameId: 'senders', title: 'GuessArt', body: 'Your turn' };
    await relay.fetch(post('/notify', message), env);
    return true;
  },
};

describe('both web push senders', () => {
  beforeEach(() => {
    sent.mockClear();
    vi.stubGlobal('fetch', sent);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['app', 'relay'] as const)('%s: sends one urgent, signed push', async (name) => {
    const vapid = await makeVapid();
    const receiver = await makeReceiver();
    expect(await senders[name](vapid, receiver.target)).toBe(true);
    const pushes = sent.mock.calls.filter(([url]) => new URL(url).origin !== NTFY);
    expect(pushes).toHaveLength(1);
    const [url, init] = pushes[0];
    expect(url).toBe(receiver.target.endpoint);
    const { Authorization, ...headers } = init.headers as Record<string, string>;
    // Without `Urgency` a push counts as `normal` and may wait while the phone saves power.
    expect(headers).toEqual({
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    });
    expect(await readVapidHeader(Authorization, vapid)).toMatchObject({
      aud: 'https://fcm.googleapis.com',
      sub: SITE,
    });
    expect(JSON.parse(await decrypt(init.body as Uint8Array, receiver))).toMatchObject({
      title: 'GuessArt',
      body: 'Your turn',
    });
  });

  it.each([
    ['https://fcm.googleapis.com/fcm/send/abc', true],
    ['https://android.googleapis.com/gcm/send/abc', true],
    ['https://updates.push.services.mozilla.com/wpush/v2/abc', true],
    ['https://db5p.notify.windows.com/w/?token=abc', true],
    ['https://web.push.apple.com/abc', true],
    ['https://api.push.apple.com/abc', true],
    ['http://fcm.googleapis.com/fcm/send/abc', false],
    ['https://fcm.googleapis.com:8443/fcm/send/abc', false],
    ['https://fcm.googleapis.com.evil.example/abc', false],
    ['https://push.example/abc', false],
    ['no url', false],
  ])('accept the same push services: %s %s', async (endpoint, accepted) => {
    const vapid = await makeVapid();
    const target = { ...(await makeReceiver()).target, endpoint };
    expect({
      app: await senders.app(vapid, target),
      relay: await senders.relay(vapid, target),
    }).toEqual({ app: accepted, relay: accepted });
  });
});
