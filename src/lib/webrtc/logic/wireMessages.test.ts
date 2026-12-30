import { describe, it, expect } from 'vitest';
import { clientProbe, encodeLine, hostHello, identifyMessage, wrapSignal } from './wireMessages';
import { decodeNdjsonChunk } from '../trackerProtocol';

describe('wireMessages', () => {
  it('encodeLine ends the JSON with a newline that decodeNdjsonChunk reads back', () => {
    const line = encodeLine(hostHello('party-1'));
    expect(line).toBe('{"type":"host_hello","partyId":"party-1"}\n');
    expect(decodeNdjsonChunk(line)).toEqual([{ type: 'host_hello', partyId: 'party-1' }]);
  });

  it('clientProbe carries the party and whatever identity is known', () => {
    expect(encodeLine(clientProbe('p', { name: 'Ann', deviceId: 'd1' }))).toBe(
      '{"type":"client_probe","partyId":"p","deviceId":"d1","name":"Ann"}\n',
    );
    expect(encodeLine(clientProbe('p'))).toBe('{"type":"client_probe","partyId":"p"}\n');
  });

  it('identifyMessage keeps the wire field order', () => {
    const msg = identifyMessage({ name: 'Ann', hue: 120, deviceId: 'd1' }, 'c1');
    expect(JSON.stringify(msg)).toBe(
      '{"type":"identify","name":"Ann","hue":120,"deviceId":"d1","connectionId":"c1"}',
    );
  });

  it('names the secret in identify only, never in the probe any swarm member gets (#2190)', () => {
    const identity = { name: 'Ann', hue: 120, deviceId: 'd1', secret: 's3' };
    expect(identifyMessage(identity, 'c1').secret).toBe('s3');
    expect(JSON.stringify(clientProbe('p', identity))).not.toContain('s3');
  });

  it('wrapSignal pairs the connection id with the signal', () => {
    expect(wrapSignal('c1', { type: 'offer', sdp: 'x' })).toEqual({
      connectionId: 'c1',
      signal: { type: 'offer', sdp: 'x' },
    });
  });
});
