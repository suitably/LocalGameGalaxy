import { describe, expect, it } from 'vitest';
import { isShareableRelayUrl, shareableRelayUrl } from './shareableRelay';

describe('isShareableRelayUrl', () => {
  it.each([
    'http://localhost:3000',
    'http://LOCALHOST',
    'http://127.0.0.1:3000',
    'http://127.5.6.7',
    'http://[::1]:3000',
    '',
    'not a url',
  ])('rejects %s', (u) => expect(isShareableRelayUrl(u)).toBe(false));
  it('rejects null and undefined', () => {
    expect(isShareableRelayUrl(null)).toBe(false);
    expect(isShareableRelayUrl(undefined)).toBe(false);
  });
  it.each(['http://192.168.1.5:3000', 'https://relay.example.com', 'http://10.0.0.2:3000'])(
    'accepts %s',
    (u) => expect(isShareableRelayUrl(u)).toBe(true),
  );
  it('shareableRelayUrl filters', () => {
    expect(shareableRelayUrl('http://localhost:1')).toBeUndefined();
    expect(shareableRelayUrl('https://r.example')).toBe('https://r.example');
  });
});
