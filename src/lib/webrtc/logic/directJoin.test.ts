import { describe, expect, it } from 'vitest';
import {
  buildListenerAnswer,
  fingerprintOf,
  formatDirectJoin,
  icePasswordOf,
  parseDirectJoin,
  readDirectJoin,
  withDirectJoin,
  type DirectJoin,
} from './directJoin';

// base64url of the bytes 0..31
const HASH = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const JOIN: DirectJoin = { addresses: ['192.168.1.20'], port: 47800, certHash: HASH };
const OFFER = [
  'v=0',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'a=ice-ufrag:Ab12',
  'a=ice-pwd:abcdefghijklmnopqrstuv+/',
  'a=setup:actpass',
  '',
].join('\r\n');

describe('formatDirectJoin / parseDirectJoin', () => {
  it('round-trips one address in 62 characters with the parameter name', () => {
    const value = formatDirectJoin(JOIN);
    expect(value).toBe(`192.168.1.20:47800:${HASH}`);
    expect(`wd=${value}`).toHaveLength(65);
    expect(parseDirectJoin(value)).toEqual(JOIN);
  });

  it('round-trips several addresses', () => {
    const join = { ...JOIN, addresses: ['192.168.1.20', '10.42.0.1'] };
    expect(parseDirectJoin(formatDirectJoin(join))).toEqual(join);
  });

  it('drops addresses that are not IPv4 and refuses an empty list', () => {
    expect(formatDirectJoin({ ...JOIN, addresses: ['fe80::1', '10.0.0.5'] })).toBe(
      `10.0.0.5:47800:${HASH}`,
    );
    expect(formatDirectJoin({ ...JOIN, addresses: ['host.local'] })).toBeNull();
    expect(formatDirectJoin({ ...JOIN, port: 0 })).toBeNull();
    expect(formatDirectJoin({ ...JOIN, certHash: 'short' })).toBeNull();
  });

  it.each([
    null,
    '',
    'nonsense',
    `192.168.1.20:47800:${HASH}x`,
    `192.168.1.999:47800:${HASH}`,
    `192.168.1.20:70000:${HASH}`,
    `192.168.1.20:0:${HASH}`,
    `1.1.1.1,2.2.2.2,3.3.3.3,4.4.4.4,5.5.5.5:47800:${HASH}`,
    `192.168.1.20\r\na=evil:47800:${HASH}`,
  ])('rejects %j', (value) => {
    expect(parseDirectJoin(value)).toBeNull();
  });
});

describe('withDirectJoin / readDirectJoin', () => {
  it('adds the join data to an invite link and reads it back', () => {
    const url = withDirectJoin('https://games.example/#/party/join?r=abc&k=key', JOIN);
    expect(url).toBe(
      `https://games.example/#/party/join?r=abc&k=key&wd=192.168.1.20:47800:${HASH}`,
    );
    const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
    expect(readDirectJoin(params)).toEqual(JOIN);
    expect(params.get('r')).toBe('abc');
  });

  it('leaves the link alone without usable join data', () => {
    expect(withDirectJoin('https://games.example/#/x?r=1', { ...JOIN, addresses: [] })).toBe(
      'https://games.example/#/x?r=1',
    );
    expect(readDirectJoin(new URLSearchParams('r=1'))).toBeNull();
  });
});

describe('fingerprintOf', () => {
  it('turns the hash into colon-separated upper-case hex', () => {
    const fingerprint = fingerprintOf(HASH);
    expect(fingerprint?.startsWith('00:01:02:03')).toBe(true);
    expect(fingerprint?.endsWith('1D:1E:1F')).toBe(true);
    expect(fingerprint?.split(':')).toHaveLength(32);
  });

  it('rejects a malformed hash', () => {
    expect(fingerprintOf('abc')).toBeNull();
  });
});

describe('buildListenerAnswer', () => {
  it('names the host after the guest password and lists the join data', () => {
    const answer = buildListenerAnswer(JOIN, OFFER);
    expect(answer).toContain('a=ice-ufrag:wd1/abcdefghijklmnopqrstuv+/\r\n');
    expect(answer).toContain('a=ice-pwd:wd1/abcdefghijklmnopqrstuv+/\r\n');
    expect(answer).toContain('a=ice-lite\r\n');
    expect(answer).toContain('a=setup:passive\r\n');
    expect(answer).toContain('a=fingerprint:sha-256 00:01:02:');
    expect(answer).toContain('a=candidate:1 1 UDP 2130706431 192.168.1.20 47800 typ host\r\n');
    expect(answer).toContain('m=application 47800 UDP/DTLS/SCTP webrtc-datachannel\r\n');
  });

  it('adds one candidate per address with falling priority', () => {
    const answer = buildListenerAnswer(
      { ...JOIN, addresses: ['192.168.1.20', '10.42.0.1'] },
      OFFER,
    );
    expect(answer).toContain('a=candidate:2 1 UDP 2130706430 10.42.0.1 47800 typ host\r\n');
  });

  it('returns null without a usable password or join data', () => {
    expect(buildListenerAnswer(JOIN, 'v=0\r\na=ice-pwd:short\r\n')).toBeNull();
    expect(buildListenerAnswer({ ...JOIN, addresses: [] }, OFFER)).toBeNull();
    expect(icePasswordOf(OFFER)).toBe('abcdefghijklmnopqrstuv+/');
  });
});
