import { describe, expect, it } from 'vitest';
import { isLoopbackUrl, parseRoomListener } from './roomListenerApi';

const HASH = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const BODY = {
  available: true,
  udpPort: 47800,
  certHash: HASH,
  addresses: ['192.168.1.20'],
  controlUrl: `ws://127.0.0.1:41234/host?token=${'b'.repeat(48)}`,
};

describe('parseRoomListener', () => {
  it('reads the join data and the control socket', () => {
    expect(parseRoomListener(BODY)).toEqual({
      join: { addresses: ['192.168.1.20'], port: 47800, certHash: HASH },
      controlUrl: BODY.controlUrl,
    });
  });

  it.each([
    ['no listener', { available: false }],
    ['not an object', 'yes'],
    ['no address (device offline)', { ...BODY, addresses: [] }],
    [
      'a control socket on another host',
      { ...BODY, controlUrl: 'ws://evil.example:1/host?token=bbbbbbbbbbbbbbbbbbbb' },
    ],
    ['a malformed hash', { ...BODY, certHash: 'short' }],
    ['a port out of range', { ...BODY, udpPort: 70000 }],
  ])('returns null for %s', (_, body) => {
    expect(parseRoomListener(body)).toBeNull();
  });
});

describe('isLoopbackUrl', () => {
  it('accepts a server on this device only', () => {
    expect(isLoopbackUrl('http://localhost:3000')).toBe(true);
    expect(isLoopbackUrl('http://127.0.0.1:3000/')).toBe(true);
    expect(isLoopbackUrl('http://192.168.1.20:3000')).toBe(false);
    expect(isLoopbackUrl('https://abc.trycloudflare.com')).toBe(false);
    expect(isLoopbackUrl('not a url')).toBe(false);
  });
});
