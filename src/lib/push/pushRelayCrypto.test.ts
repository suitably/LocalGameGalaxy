/** The push relay's own copy of the Web Push crypto (#1524), checked like the app worker's. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createVapidAuthHeader,
  encryptPayload,
  generateVapidKeys,
  loadOrCreateVapidKeys,
  sendWebPush,
} from '../../../server/cloudflare-push-relay/webpush';
import { decrypt, makeReceiver, makeVapid, readVapidHeader } from './webPush.testUtils';

const SERVICE = 'https://fcm.googleapis.com';
const SUBJECT = 'https://nexumia.de';

afterEach(() => vi.unstubAllGlobals());

describe('web push crypto (server/cloudflare-push-relay/webpush.ts)', () => {
  it('encrypts a payload the subscription can decrypt', async () => {
    const receiver = await makeReceiver();
    const text = '{"title":"Du bist dran 🎲"}';
    expect(await decrypt(await encryptPayload(receiver.target, text), receiver)).toBe(text);
  });

  it('signs a VAPID token the public key verifies, for the push service origin', async () => {
    const vapid = await makeVapid();
    const { publicKey, privateKey } = vapid.keys;
    const { authorization } = await createVapidAuthHeader(SERVICE, SUBJECT, publicKey, privateKey);
    const claims = await readVapidHeader(authorization, vapid);
    expect(claims).toMatchObject({ aud: SERVICE, sub: SUBJECT });
    const hoursLeft = (claims.exp * 1000 - Date.now()) / 3_600_000;
    expect(hoursLeft).toBeGreaterThan(11);
    expect(hoursLeft).toBeLessThanOrEqual(24); // push services refuse a longer one
  });

  it('sends one signed and encrypted request and reports the answer', async () => {
    const vapid = await makeVapid();
    const receiver = await makeReceiver();
    const fetchMock = vi.fn(async () => new Response(null, { status: 410 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await sendWebPush(receiver.target, 'hello', {
      vapidPublicKey: vapid.keys.publicKey,
      vapidPrivateKey: vapid.keys.privateKey,
      vapidSubject: SUBJECT,
    });
    expect(result).toMatchObject({ success: false, statusCode: 410 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(receiver.target.endpoint);
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(await readVapidHeader(headers.Authorization, vapid)).toMatchObject({ aud: SERVICE });
    expect(await decrypt(init.body as Uint8Array, receiver)).toBe('hello');
  });

  it('keeps the generated key pair and replaces an unreadable one', async () => {
    const rows = new Map<string, string>([['config:vapid_keys', '{broken']]);
    const kv = {
      get: async (key: string) => rows.get(key) ?? null,
      put: async (key: string, value: string) => void rows.set(key, value),
      delete: async (key: string) => void rows.delete(key),
      list: async () => ({ keys: [] }),
    };
    const first = await loadOrCreateVapidKeys(kv);
    expect(await loadOrCreateVapidKeys(kv)).toEqual(first);
    expect(await generateVapidKeys()).not.toEqual(first);
  });
});
