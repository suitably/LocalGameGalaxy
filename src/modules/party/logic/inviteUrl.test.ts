import { describe, expect, it } from 'vitest';
import { inviteUrlFor } from './inviteUrl';

const shareUrl = 'https://example.test/#/party?room=ABC&key=k';
const join = { addresses: ['192.168.1.20'], port: 47800, certHash: 'A'.repeat(43) };
const offer = { offerId: 'abc', packed: 'xyz' };

describe('inviteUrlFor', () => {
  it('carries the join data of a room listener, not the offer', () => {
    expect(inviteUrlFor(shareUrl, join, offer)).toBe(
      `${shareUrl}&wd=192.168.1.20:47800:${join.certHash}`,
    );
  });

  it('carries the offer without a listener', () => {
    expect(inviteUrlFor(shareUrl, null, offer)).toBe(`${shareUrl}&o=abc.xyz`);
  });

  it('is the plain link with neither', () => {
    expect(inviteUrlFor(shareUrl, null)).toBe(shareUrl);
  });
});
