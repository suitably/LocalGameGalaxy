/** The receiving side of Web Push, to check both senders (app worker and push relay). */
import { expect } from 'vitest';
import { concat, fromBase64Url, hkdf, toBase64Url } from '../../../cloudflare/webPush';

const utf8 = (s: string) => new TextEncoder().encode(s);

/** A browser-side subscription: its ECDH key pair and auth secret. */
export async function makeReceiver() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    pair,
    publicKey,
    auth,
    target: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: toBase64Url(publicKey), auth: toBase64Url(auth) },
    },
  };
}

/** Decrypts like the browser's push stack does (RFC 8291, receiver side). */
export async function decrypt(
  body: Uint8Array,
  receiver: Awaited<ReturnType<typeof makeReceiver>>,
) {
  const salt = body.slice(0, 16);
  const idLength = body[20];
  const senderKey = body.slice(21, 21 + idLength);
  const ciphertext = body.slice(21 + idLength);
  const sender = await crypto.subtle.importKey(
    'raw',
    senderKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: sender }, receiver.pair.privateKey, 256),
  );
  const ikm = await hkdf(
    receiver.auth,
    shared,
    concat(utf8('WebPush: info\0'), receiver.publicKey, senderKey),
    32,
  );
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext),
  );
  expect(plain[plain.length - 1]).toBe(2);
  expect([...body.slice(16, 20)]).toEqual([0, 0, 0x10, 0]);
  return new TextDecoder().decode(plain.slice(0, -1));
}

export async function makeVapid() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    pair,
    keys: { publicKey: toBase64Url(raw), privateKey: jwk.d!, subject: 'https://nexumia.de' },
  };
}

/** The claims of a `vapid` Authorization header, after checking key and signature like a push service. */
export async function readVapidHeader(
  header: string,
  vapid: Awaited<ReturnType<typeof makeVapid>>,
): Promise<{ aud: string; exp: number; sub: string }> {
  const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
  expect(key).toBe(vapid.keys.publicKey);
  const [head, claims, signature] = token.split('.');
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    vapid.pair.publicKey,
    fromBase64Url(signature),
    utf8(`${head}.${claims}`),
  );
  expect(valid).toBe(true);
  return JSON.parse(new TextDecoder().decode(fromBase64Url(claims)));
}
