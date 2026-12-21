import { describe, expect, it } from 'vitest';
import { formatAnswer, parseAnswer, readOffer, withOffer, withoutOffer } from './qrJoin';

const offer = { offerId: 'qr_k3j9x2ab', packed: 'AbC-_123' };
const SHARE = 'https://example.org/#/party?room=ABCDEF&key=K';

describe('party QR join texts', () => {
  it('adds the offer to the invite link and reads it back', () => {
    const url = withOffer(SHARE, offer);
    expect(url).toBe(`${SHARE}&o=qr_k3j9x2ab.AbC-_123`);
    const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
    expect(readOffer(params)).toEqual(offer);
    expect(params.get('room')).toBe('ABCDEF');
  });

  it('reads no offer from a plain invite link or a malformed value', () => {
    expect(readOffer(new URLSearchParams('room=ABCDEF'))).toBeNull();
    expect(readOffer(new URLSearchParams('o=nodot'))).toBeNull();
    expect(readOffer(new URLSearchParams('o=a.b.c'))).toBeNull();
    expect(readOffer(new URLSearchParams('o=a.b%0Ac'))).toBeNull();
  });

  it('removes the offer from a location hash and keeps the rest', () => {
    expect(withoutOffer('#/party?room=ABCDEF&key=K&o=a.b')).toBe('#/party?room=ABCDEF&key=K');
    expect(withoutOffer('#/party?o=a.b')).toBe('#/party');
    expect(withoutOffer('#/party?room=ABCDEF')).toBe('#/party?room=ABCDEF');
    expect(withoutOffer('#/party')).toBe('#/party');
  });

  it('formats and parses the guest’s answer code', () => {
    const text = formatAnswer(offer);
    expect(text).toBe('nxa1.qr_k3j9x2ab.AbC-_123');
    expect(parseAnswer(` ${text}\n`)).toEqual(offer);
    expect(parseAnswer('https://example.org/#/party?room=ABCDEF')).toBeNull();
    expect(parseAnswer('nxa2.a.b')).toBeNull();
    expect(parseAnswer('nxa1.a')).toBeNull();
  });
});
