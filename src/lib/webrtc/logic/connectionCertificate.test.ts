import type { SignalData } from '@thaunknown/simple-peer/lite.js';
import { describe, expect, it } from 'vitest';
import { certificateIn, keepsCertificate, parseFingerprint } from './connectionCertificate';

const line = (byte: string, hash = 'sha-256') =>
  `a=fingerprint:${hash} ${Array(32).fill(byte).join(':')}`;
const sdp = (...lines: string[]) =>
  ['v=0', ...lines, 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', ''].join('\r\n');
const A = 'aa'.repeat(32);

describe('certificateIn', () => {
  it('reads the certificate, also when every section repeats it', () => {
    expect(certificateIn(sdp(line('AA')))).toBe(A);
    expect(certificateIn(sdp(line('AA'), line('aa', 'SHA-256')))).toBe(A);
  });

  it.each([
    ['none', sdp()],
    ['two', sdp(line('AA'), line('BB'))],
    ['a second one with another hash', sdp(line('AA'), line('BB', 'sha-1'))],
    ['a second one in another spelling', sdp(line('AA'), `A=FINGERPRINT:sha-256  BB`)],
    ['a second one behind a bare carriage return', `${sdp(line('AA'))}\r${line('BB')}`],
    ['a short one', sdp('a=fingerprint:sha-256 AA:AA')],
    ['no text', [sdp(line('AA'))]],
  ])('is not certain with %s', (_, description) => {
    expect(certificateIn(description)).toBeUndefined();
  });
});

describe('keepsCertificate', () => {
  const signal = (value: unknown) => value as SignalData;

  it('lets candidates and descriptions with the same certificate through', () => {
    expect(keepsCertificate(signal({ candidate: {} }), A)).toBe(true);
    expect(keepsCertificate(signal({ type: 'offer', sdp: sdp(line('AA')) }), A)).toBe(true);
    expect(keepsCertificate(signal({ type: 'offer', sdp: sdp() }), undefined)).toBe(true);
  });

  it.each([
    [{ type: 'offer', sdp: sdp(line('BB')) }],
    [{ sdp: [sdp(line('AA'))] }],
    [JSON.stringify({ type: 'offer', sdp: sdp(line('AA')) })],
  ])('stops anything else (%#)', (value) => {
    expect(keepsCertificate(signal(value), A)).toBe(false);
  });
});

it('parseFingerprint takes only what certificateIn returns', () => {
  expect(parseFingerprint(A)).toBe(A);
  for (const value of [undefined, 7, A.toUpperCase(), A.slice(1)]) {
    expect(parseFingerprint(value)).toBeUndefined();
  }
});
