// GENERATED from cloudflare/webPush.ts of suitably/LocalGameGalaxy by `npm run sync:push-relay`.
// Do not edit anything above the line "END OF GENERATED CODE".
/**
 * Web Push: VAPID signature (RFC 8292), aes128gcm payload encryption (RFC 8291), request headers
 * and the accepted push services, with Web Crypto only [ID: CF-WEB-PUSH]
 *
 * One source for two workers (#2601): the app's own (`cloudflare/webPush.ts`) and the push relay,
 * whose folder `server/cloudflare-push-relay` gets its copy `webpush.ts` from
 * `npm run sync:push-relay`. Therefore this file imports nothing.
 */

type Bytes = Uint8Array<ArrayBuffer>;

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface VapidKeys {
  /** Uncompressed P-256 public key, base64url (65 bytes). */
  publicKey: string;
  /** Private scalar `d`, base64url (32 bytes). */
  privateKey: string;
  /** Contact for the push service: `mailto:` or an https URL. */
  subject: string;
}

export function toBase64Url(data: Uint8Array): string {
  let binary = '';
  for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(value: string): Bytes {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

export function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

const utf8 = (s: string): Bytes => new TextEncoder().encode(s);

/** HKDF-SHA-256 (extract + expand) as one Web Crypto call. */
export async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    bytes * 8,
  );
  return new Uint8Array(bits);
}

/** `Authorization` header for the push service at `audience` (its origin). */
export async function vapidAuthorization(audience: string, vapid: VapidKeys): Promise<string> {
  const pub = fromBase64Url(vapid.publicKey);
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: toBase64Url(pub.slice(1, 33)),
      y: toBase64Url(pub.slice(33, 65)),
      // Some generators print plain base64, which a JWK does not allow.
      d: toBase64Url(fromBase64Url(vapid.privateKey)),
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const header = toBase64Url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64Url(
    utf8(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: vapid.subject,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  // Web Crypto's ECDSA signature is already the raw r || s form that JWT expects.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    utf8(unsigned),
  );
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${vapid.publicKey}`;
}

/** One aes128gcm record for the subscription's keys: salt, record size, sender key, ciphertext. */
export async function encryptForSubscription(target: PushTarget, payload: string): Promise<Bytes> {
  const receiverKey = fromBase64Url(target.keys.p256dh);
  const authSecret = fromBase64Url(target.keys.auth);
  const receiver = await crypto.subtle.importKey(
    'raw',
    receiverKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const sender = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const senderKey = new Uint8Array(await crypto.subtle.exportKey('raw', sender.publicKey));
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: receiver }, sender.privateKey, 256),
  );

  const ikm = await hkdf(
    authSecret,
    shared,
    concat(utf8('WebPush: info\0'), receiverKey, senderKey),
    32,
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // Padding delimiter 0x02 marks the last (and only) record.
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce },
      aesKey,
      concat(utf8(payload), new Uint8Array([2])),
    ),
  );
  const recordSize = new Uint8Array([0, 0, 0x10, 0]); // 4096, big-endian
  return concat(salt, recordSize, new Uint8Array([senderKey.length]), senderKey, ciphertext);
}

/** Push services of Chrome/Android (FCM), Firefox, Edge/Windows and Safari/iOS. */
function isPushServiceHost(hostname: string): boolean {
  return (
    hostname === 'fcm.googleapis.com' ||
    hostname === 'android.googleapis.com' ||
    hostname.endsWith('.push.services.mozilla.com') ||
    hostname.endsWith('.notify.windows.com') ||
    hostname.endsWith('.push.apple.com')
  );
}

/** Whether a worker may post there: the address comes from whoever calls it. */
export function isPushEndpoint(endpoint: unknown): boolean {
  try {
    const { protocol, hostname, port } = new URL(String(endpoint));
    return protocol === 'https:' && port === '' && isPushServiceHost(hostname);
  } catch {
    return false;
  }
}

/** Sends one encrypted notification; resolves to the push service's status and its reason. */
export async function sendWebPush(
  target: PushTarget,
  payload: string,
  vapid: VapidKeys,
): Promise<{ status: number; detail: string }> {
  const endpoint = new URL(target.endpoint);
  const res = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(endpoint.origin, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      // Without it a push counts as `normal` and may wait while the phone saves power (RFC 8030).
      Urgency: 'high',
    },
    body: await encryptForSubscription(target, payload),
  });
  // Push services explain refusals in the body (e.g. FCM: "the key in the authorization
  // header does not correspond to the sender ID"); passed on for diagnosis.
  const detail = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 300);
  return { status: res.status, detail };
}

// ─── END OF GENERATED CODE ─── below: what only the relay needs, edited here ───

/**
 * What the relay uses of a Workers KV namespace. Declared here, not taken from
 * `@cloudflare/workers-types`: this folder has no packages, and clones update only `worker.ts`
 * and `webpush.ts`.
 */
export interface PushStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string }): Promise<{ keys: { name: string }[] }>;
}

export type KeyPair = Pick<VapidKeys, 'publicKey' | 'privateKey'>;

// Public half of the pair this relay once shipped in the repository (#587); its private key is
// public too, so a KV store still holding it gets a fresh pair.
const LEAKED_VAPID_PUBLIC_KEY =
  'BHrLPvbicI8okK9MJHcncBp3JYl998H_ubF_3BYtmPuWnn0IVPIiv0ScLHQNjNdsZVT5sOZpjpRF4WMVOm2KhOA';

/** A new P-256 pair, base64url like the secrets. */
async function generateKeyPair(): Promise<KeyPair> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
  ]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: toBase64Url(publicKey), privateKey: d! };
}

/** The pair kept in KV, generated and stored on first use. Clients re-subscribe on a new key. */
export async function loadOrCreateVapidKeys(kv: PushStore): Promise<KeyPair> {
  let stored: Partial<KeyPair> | null = null;
  try {
    stored = JSON.parse((await kv.get('config:vapid_keys')) ?? 'null');
  } catch {
    // Corrupt KV, regenerate
  }
  if (stored?.publicKey && stored.privateKey && stored.publicKey !== LEAKED_VAPID_PUBLIC_KEY) {
    return stored as KeyPair;
  }
  const generated = await generateKeyPair();
  await kv.put('config:vapid_keys', JSON.stringify(generated));
  return generated;
}

/**
 * Where a notification leads. `path` opens the app the receiving device uses; the host of the
 * link is dropped, so nobody can send players to another site. `link` is the full address for
 * ntfy, only for an app this relay knows.
 */
export function appLink(
  raw: unknown,
  allowedOrigins: string | undefined,
): { path: string; link?: string } {
  const origins = (allowedOrigins || 'https://games.nexumia.de')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''));
  try {
    const url = new URL(String(raw || '/'), 'https://path.invalid');
    // `//host/…` as a path would be another host again.
    const path = `/${url.pathname.replace(/^\/+/, '')}${url.search}${url.hash}`;
    return { path, link: origins.includes(url.origin) ? url.toString() : undefined };
  } catch {
    return { path: '/' };
  }
}
