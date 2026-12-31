import { describe, expect, it } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import type { ShareStatus } from '../../../lib/companion/libraryShareApi';
import {
  lookFailure,
  parseOfferBody,
  parseOfferMessage,
  receivedState,
  receiveOffer,
  sentState,
  withReply,
  withShareStatus,
  type OfferBody,
  type SentOffer,
} from './libraryOffer';

const sent: SentOffer = {
  id: 'o1',
  guestId: 'guest',
  address: '192.168.1.2:3000',
  code: 'abcd',
  codeExpiresAt: 600,
  expiresAt: 7200,
  reply: null,
  joined: false,
  ended: false,
};
const status = (patch: Partial<ShareStatus> = {}): ShareStatus => ({
  active: true,
  expiresAt: 7200,
  codePending: true,
  peer: null,
  address: sent.address,
  ...patch,
});
const expected = { roomId: 'R', from: 'host', to: 'guest' };
const offer: OfferBody = {
  ...expected,
  id: 'o1',
  t: 'offer',
  address: sent.address,
  code: 'abcd',
  codeLeftMs: 500,
};

describe('offer messages', () => {
  it('takes only its own kind with a box', () => {
    const message = { kind: 'library-offer', from: 'a', to: 'b', box: { iv: 'i', data: 'd' } };
    expect(parseOfferMessage(message)).toEqual(message);
    expect(parseOfferMessage({ ...message, kind: 'state' })).toBeNull();
    expect(parseOfferMessage({ ...message, box: { iv: 'i' } })).toBeNull();
    expect(parseOfferMessage(null)).toBeNull();
  });

  it('refuses a box made for another room or direction', () => {
    expect(parseOfferBody(offer, expected)).toEqual(offer);
    expect(parseOfferBody(offer, { ...expected, roomId: 'S' })).toBeNull();
    expect(parseOfferBody(offer, { roomId: 'R', from: 'guest', to: 'host' })).toBeNull();
    expect(parseOfferBody({ ...offer, code: undefined }, expected)).toBeNull();
    expect(parseOfferBody({ ...offer, codeLeftMs: 'long' }, expected)).toBeNull();
  });
});

describe('what the owner sees', () => {
  it('follows replies and never goes back', () => {
    const opened = withReply(withReply(sent, 'seen'), 'opened');
    expect(sentState(withReply(opened, 'seen'), 0)).toBe('opened');
    expect(sentState(withReply(withReply(sent, 'declined'), 'opened'), 0)).toBe('declined');
  });

  it('runs out with the code unless a device joined', () => {
    expect(sentState(sent, 599)).toBe('sent');
    expect(sentState(sent, 600)).toBe('codeExpired');
    const joined = withShareStatus(sent, status({ codePending: false, peer: peer() }), 100);
    expect(sentState(joined, 900)).toBe('joined');
    expect(sentState(joined, 7200)).toBe('ended');
    expect(sentState(withShareStatus(sent, status({ codePending: false }), 100), 100)).toBe(
      'codeExpired',
    );
  });

  it('ends when the share is closed or replaced', () => {
    expect(sentState(withShareStatus(sent, status({ active: false }), 0), 0)).toBe('ended');
    expect(sentState(withShareStatus(sent, status({ expiresAt: 9000 }), 0), 0)).toBe('ended');
  });
});

const peer = () => ({ name: 'n', address: '192.168.1.3', since: 1 });

describe('what the guest sees', () => {
  it('counts the code from its own clock and keeps what happened on a repeat', () => {
    const first = receiveOffer(null, offer, new Set(), 1000);
    expect(first?.codeExpiresAt).toBe(1500);
    const failed = { ...first!, failure: { why: 'unreachable' as const } };
    const repeated = receiveOffer(failed, { ...offer, codeLeftMs: 400 }, new Set(), 1100);
    expect(repeated?.failure).toEqual({ why: 'unreachable' });
    expect(receivedState(repeated!, 1499)).toBe('offered');
    expect(receivedState(repeated!, 1500)).toBe('codeExpired');
  });

  it('marks a withdrawal and ignores what it answered for good', () => {
    const first = receiveOffer(null, offer, new Set(), 0);
    const gone = receiveOffer(first, { ...expected, id: 'o1', t: 'withdrawn' }, new Set(), 0);
    expect(receivedState(gone!, 0)).toBe('withdrawn');
    expect(receiveOffer(null, offer, new Set(['o1']), 0)).toBeNull();
  });
});

describe('why looking failed', () => {
  const refused = (reason: string) => new CompanionRequestError(400, reason);

  // The texts of `server/src/plugins/share/pullClient.ts`.
  it.each([
    ['The other server did not answer.', 'unreachable'],
    ['Library sharing works only with a server on the local network.', 'unreachable'],
    ['The server address could not be found.', 'unreachable'],
    ['The share has ended or the code was wrong.', 'codeGone'],
    ['A download is running.', 'other'],
  ])('reads "%s"', (reason, why) => {
    expect(lookFailure(refused(reason), 'connect').why).toBe(why);
  });

  it('tells a silent own host from a silent other one', () => {
    expect(lookFailure(new TypeError('Failed to fetch'), 'status').why).toBe('ownHostDown');
    expect(lookFailure(new Error('API Request Timeout'), 'status').why).toBe('ownHostDown');
    expect(lookFailure(new Error('API Request Timeout'), 'connect').why).toBe('unreachable');
  });
});
