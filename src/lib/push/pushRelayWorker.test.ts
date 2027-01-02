/** The deployed push relay (`server/cloudflare-push-relay/worker.ts`), called like Workers does (#1611). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import relay, { type Env } from '../../../server/cloudflare-push-relay/worker';
import { decrypt, makeReceiver } from './webPush.testUtils';

const NTFY = 'https://ntfy.example';
const PUSH = 'https://fcm.googleapis.com/fcm/send/abc';

function makeStore() {
  const rows = new Map<string, string>();
  const store = {
    get: async (key: string) => rows.get(key) ?? null,
    put: vi.fn(async (key: string, value: string) => void rows.set(key, value)),
    delete: async (key: string) => void rows.delete(key),
    list: async ({ prefix }: { prefix: string }) => ({
      keys: [...rows.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name })),
    }),
  };
  return { rows, store, stored: (key: string) => JSON.parse(rows.get(key) ?? 'null') };
}

const call = (env: Env, path: string, init?: RequestInit) =>
  relay.fetch(new Request(`https://relay.example${path}`, init), env);
const post = (env: Env, path: string, body: unknown) =>
  call(env, path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

const isNtfy = (url: string) => new URL(url).origin === NTFY;

/** Answers per host; everything the relay sends out is recorded. */
let pushStatus = 201;
const sent = vi.fn(async (url: string, init: RequestInit) => {
  void init;
  return new Response(null, { status: isNtfy(url) ? 200 : pushStatus });
});
const ntfyMessages = () =>
  sent.mock.calls
    .filter(([url]) => isNtfy(url))
    .map(([, init]) => JSON.parse(String(init.body)) as Record<string, unknown>);
const pushes = () => sent.mock.calls.filter(([url]) => !isNtfy(url));

describe('push relay worker', () => {
  let kv: ReturnType<typeof makeStore>;
  let env: Env;

  beforeEach(() => {
    pushStatus = 201;
    sent.mockClear();
    vi.stubGlobal('fetch', sent);
    kv = makeStore();
    env = { PUSH_KV: kv.store, NTFY_SERVER: `${NTFY}/` };
  });
  afterEach(() => vi.unstubAllGlobals());

  it('says whether registrations are kept, and answers preflight and unknown paths', async () => {
    expect(await (await call(env, '/health')).json()).toMatchObject({
      status: 'ok',
      kvBound: true,
    });
    expect(await (await call({}, '/')).json()).toMatchObject({ kvBound: false });
    const preflight = await call(env, '/api/push/notify', { method: 'OPTIONS' });
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await call(env, '/nothing')).status).toBe(404);
    expect((await call(env, '/notify')).status).toBe(404); // POST only
  });

  it('gives the public key of its secrets, else of the pair in KV, else none', async () => {
    const keyOf = async (e: Env) => (await call(e, '/api/push/vapid-public-key')).json();
    expect(await keyOf({ VAPID_PUBLIC_KEY: ' pub\n', VAPID_PRIVATE_KEY: 'priv' })).toEqual({
      publicKey: 'pub',
    });
    const { publicKey } = await keyOf(env);
    expect(publicKey).toHaveLength(87); // 65 bytes, base64url
    expect(await keyOf(env)).toEqual({ publicKey });
    expect((await call({}, '/vapid-public-key')).status).toBe(503);
  });

  it.each([
    ['unreadable', '{broken'],
    [
      'once public (#587)',
      JSON.stringify({
        publicKey:
          'BHrLPvbicI8okK9MJHcncBp3JYl998H_ubF_3BYtmPuWnn0IVPIiv0ScLHQNjNdsZVT5sOZpjpRF4WMVOm2KhOA',
        privateKey: 'known',
      }),
    ],
  ])('replaces a stored key pair that is %s, and keeps the new one', async (_, stored) => {
    kv.rows.set('config:vapid_keys', stored);
    // A new isolate each time: the worker remembers the pair it read.
    const keyInNewIsolate = async () => {
      vi.resetModules();
      const fresh = await import('../../../server/cloudflare-push-relay/worker');
      const res = await fresh.default.fetch(new Request('https://r.example/vapid-public-key'), env);
      return ((await res.json()) as { publicKey: string }).publicKey;
    };
    const first = await keyInNewIsolate();
    expect(kv.stored('config:vapid_keys').publicKey).toBe(first);
    expect(JSON.stringify(kv.stored('config:vapid_keys'))).not.toBe(stored);
    expect(await keyInNewIsolate()).toBe(first);
  });

  describe('/subscribe', () => {
    it('refuses a registration without game, player or a way to reach it', async () => {
      const refused = [
        {},
        '{broken',
        { playerId: 'p', method: 'ntfy' },
        { gameId: 'g', method: 'ntfy' },
        { gameId: 'g', playerId: 'p' },
      ];
      for (const body of refused) expect((await post(env, '/subscribe', body)).status).toBe(400);
      expect(kv.rows.size).toBe(0);
    });

    it('keeps an ntfy registration for 7 days, with a topic ntfy accepts', async () => {
      const topicOf = async (body: object) => {
        const res = await post(env, '/subscribe', { gameId: 'g', playerId: 'p', ...body });
        expect(res.status).toBe(200);
        return ((await res.json()) as { ntfyTopic: string }).ntfyTopic;
      };
      expect(await topicOf({ method: 'ntfy' })).toBe('lgg-g-p');
      expect(await topicOf({ ntfyTopic: 'x'.repeat(80) })).toHaveLength(64);
      expect(await topicOf({ ntfyTopic: 'a/b c' })).toBe('a_b_c');
      expect(kv.stored('sub:g:p')).toEqual({ method: 'auto', ntfyTopic: 'a_b_c' });
      expect(kv.store.put).toHaveBeenLastCalledWith('sub:g:p', expect.any(String), {
        expirationTtl: 604_800,
      });
    });
  });

  describe('/notify', () => {
    const register = (playerId: string, body: object, e = env, gameId = 'g') =>
      post(e, '/subscribe', { gameId, playerId, ...body });

    it('needs a game', async () => {
      expect((await post(env, '/notify', {})).status).toBe(400);
      expect(sent).not.toHaveBeenCalled();
    });

    it('reaches the target on ntfy, not the sender', async () => {
      await register('anna', { method: 'ntfy', ntfyTopic: 'annas' });
      await register('ben', { method: 'ntfy', ntfyTopic: 'bens' });
      const res = await post(env, '/notify', {
        gameId: 'g',
        senderPlayerId: 'anna',
        title: 'Sönntag 🎲',
        body: 'Your turn',
      });
      expect(await res.json()).toMatchObject({ success: true, totalTargets: 1, ntfySent: 2 });
      expect(sent.mock.calls.every(([url]) => url === `${NTFY}/`)).toBe(true);
      expect(ntfyMessages().map((m) => m.topic)).toEqual(['lgg-g', 'bens']);
      expect(ntfyMessages()[1]).toMatchObject({ title: 'Sönntag 🎲', message: 'Your turn' });
    });

    it('sends to one player, and to a topic named in the request', async () => {
      await register('ben', { method: 'ntfy', ntfyTopic: 'bens' });
      await register('cleo', { method: 'ntfy', ntfyTopic: 'cleos' });
      await post(env, '/notify', { gameId: 'g', targetPlayerId: 'cleo', ntfyTopic: 'x/y' });
      expect(ntfyMessages().map((m) => m.topic)).toEqual(['x_y', 'lgg-g-cleo', 'cleos']);
    });

    it('sends an encrypted push to a subscription', async () => {
      const receiver = await makeReceiver();
      await register('ben', { subscription: receiver.target });
      const message = { gameId: 'g', title: 'Story', body: 'Your turn' };
      const res = await post(env, '/notify', message);
      expect(await res.json()).toMatchObject({ webPushSent: 1, webPushFailed: 0 });
      const [[url, init]] = pushes();
      expect(url).toBe(PUSH);
      expect(JSON.parse(await decrypt(init.body as Uint8Array, receiver))).toMatchObject({
        title: 'Story',
        body: 'Your turn',
        tag: 'lgg-g',
      });
    });

    it('sends no push without VAPID keys or to a player who chose ntfy', async () => {
      const { target } = await makeReceiver();
      const noKeys: Env = { NTFY_SERVER: NTFY };
      await register('ben', { subscription: target }, noKeys, 'no-keys');
      await post(noKeys, '/notify', { gameId: 'no-keys' });
      await register('ben', { subscription: target, method: 'ntfy' });
      await post(env, '/notify', { gameId: 'g' });
      expect(pushes()).toEqual([]);
      expect(ntfyMessages()).toHaveLength(4);
    });

    it('forgets a subscription the push service no longer knows', async () => {
      const { target } = await makeReceiver();
      await register('ben', { subscription: target });
      pushStatus = 503;
      await post(env, '/notify', { gameId: 'g' });
      expect(kv.rows.has('sub:g:ben')).toBe(true);
      pushStatus = 410;
      expect(await (await post(env, '/notify', { gameId: 'g' })).json()).toMatchObject({
        webPushFailed: 1,
      });
      expect(kv.rows.has('sub:g:ben')).toBe(false);
    });

    it("keeps the push service's reason for refusing in the log, out of the public answer", async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const reason = 'The requested URL /fcm/send/abc was not found on this server.';
      sent.mockImplementationOnce(async () => new Response(reason, { status: 404 }));
      const { target } = await makeReceiver();
      await post(env, '/subscribe', { gameId: 'g1', playerId: 'ben', subscription: target });
      const answer = await (await post(env, '/notify', { gameId: 'g1' })).text();
      const logged = JSON.stringify(log.mock.calls);
      log.mockRestore();
      expect(answer).toContain('"statusCode":404');
      expect(answer).not.toContain('/fcm/send/');
      expect(logged).toContain(reason);
    });

    describe('takes neither endpoint nor link on trust (#1740)', () => {
      const APP = 'https://games.nexumia.de';
      const sendWith = async (url: unknown, e = env) => {
        const receiver = await makeReceiver();
        sent.mockClear();
        await register('ben', { subscription: receiver.target }, e);
        await post(e, '/notify', { gameId: 'g', targetPlayerId: 'ben', url });
        const payload = await decrypt(pushes()[0][1].body as Uint8Array, receiver);
        return { push: JSON.parse(payload).url, ntfy: ntfyMessages()[0].click };
      };

      it('posts to known push services only', async () => {
        const { target } = await makeReceiver();
        const foreign = [
          'https://intern.example/hook',
          'http://fcm.googleapis.com/fcm/send/abc',
          'https://fcm.googleapis.com:8443/x',
          'https://fcm.googleapis.com.evil.example/x',
          'no url',
        ];
        for (const endpoint of foreign) {
          const subscription = { ...target, endpoint };
          expect((await register('eve', { subscription, ntfyTopic: 't' })).status).toBe(400);
          // Stored before the relay checked it.
          kv.rows.set('sub:g:old', JSON.stringify({ method: 'auto', subscription }));
          await post(env, '/notify', { gameId: 'g' });
        }
        expect(kv.rows.has('sub:g:eve')).toBe(false);
        expect(pushes()).toEqual([]);
      });

      it('keeps the link of the app', async () => {
        const game = '/#/games/guessart?gameId=1&player=2';
        expect(await sendWith(`${APP}${game}`)).toEqual({ push: game, ntfy: `${APP}${game}` });
        const own = { ...env, ALLOWED_APP_ORIGINS: 'https://a.example, https://b.example/' };
        const link = `https://b.example${game}`;
        expect(await sendWith(link, own)).toEqual({ push: game, ntfy: link });
      });

      it.each([
        [`https://phishing.example/#/games`, '/#/games'],
        ['//phishing.example/x', '/x'],
        ['https://x.example//phishing.example/x', '/phishing.example/x'],
        ['https://x.example/\\phishing.example', '/phishing.example'],
        ['/#/games/guessart', '/#/games/guessart'],
        ['https://', '/'],
        [undefined, '/'],
      ])('never leads to another site: %s', async (url, push) => {
        expect(await sendWith(url)).toEqual({ push, ntfy: undefined });
      });

      it('shortens title and text to 300 characters', async () => {
        await post(env, '/notify', { gameId: 'g', title: 'T'.repeat(500), body: 'B'.repeat(500) });
        expect(ntfyMessages()[0]).toMatchObject({
          title: 'T'.repeat(300),
          message: 'B'.repeat(300),
        });
        await post(env, '/notify', { gameId: 'g', title: { a: 1 } });
        expect(ntfyMessages()[1].title).toBe('LocalGameGalaxy: Du bist dran!');
      });
    });

    it('skips unreadable records and still knows the oldest format', async () => {
      const { target } = await makeReceiver();
      kv.rows.set('sub:g:broken', '{');
      kv.rows.set('sub:g:old', JSON.stringify(target));
      const res = await post(env, '/notify', { gameId: 'g' });
      expect(await res.json()).toMatchObject({ totalTargets: 1, webPushSent: 1 });
    });
  });

  it.each([
    ['KV', () => env],
    ['memory', (): Env => ({ NTFY_SERVER: NTFY })],
  ])('/unsubscribe removes the registration from %s', async (name, makeEnv) => {
    const e = makeEnv();
    const player = { gameId: `leave-${name}`, playerId: 'ben' };
    const targets = async () => {
      const res = await post(e, '/notify', { gameId: player.gameId });
      return ((await res.json()) as { totalTargets: number }).totalTargets;
    };
    await post(e, '/subscribe', { ...player, method: 'ntfy' });
    expect(await targets()).toBe(1);
    expect((await post(e, '/unsubscribe', player)).status).toBe(200);
    expect(await targets()).toBe(0);
  });
});
