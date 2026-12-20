import { describe, expect, it } from 'vitest';
import {
  MAX_PACKED_CANDIDATES,
  buildSdp,
  packHandshake,
  parseSdp,
  unpackHandshake,
  type HandshakeDescription,
} from './compactSdp';

const FINGERPRINT =
  '23:AE:30:3F:75:BE:48:48:AC:B8:49:59:A1:40:81:48:98:0A:54:C3:2B:6E:E6:0F:33:53:AE:2B:75:FD:8C:7F';

/** A Chromium 158 data-channel offer (gathered without STUN). */
const chromiumOffer = (candidateLines: string[]) =>
  [
    'v=0',
    'o=- 917501579320168330 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=application 37071 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 192.168.1.20',
    ...candidateLines,
    'a=ice-ufrag:8oEC',
    'a=ice-pwd:P0v5mcbW9hx7VbquoyfJcGnu',
    'a=ice-options:trickle',
    `a=fingerprint:sha-256 ${FINGERPRINT}`,
    'a=setup:actpass',
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n');

const HOST_V4 =
  'a=candidate:2140395759 1 udp 2113937151 192.168.1.20 37071 typ host generation 0 network-cost 999';
const HOST_MDNS =
  'a=candidate:1 1 udp 2113937150 C55057FB-89CA-47AB-AF7C-CE84E8236451.local 53656 typ host generation 0';
const HOST_V6 = 'a=candidate:2 1 udp 2113937149 fe80::1c2d:3eff:fe4f:5a6b 40000 typ host';
const TCP = 'a=candidate:3 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active';
const SRFLX = 'a=candidate:4 1 udp 1677729535 203.0.113.7 5000 typ srflx raddr 0.0.0.0 rport 0';

const base: HandshakeDescription = {
  fingerprint: FINGERPRINT.replace(/:/g, ''),
  ufrag: '8oEC',
  pwd: 'P0v5mcbW9hx7VbquoyfJcGnu',
  candidates: [{ address: '192.168.1.20', port: 37071 }],
};

describe('parseSdp', () => {
  it('reads fingerprint, ICE credentials and UDP host candidates', () => {
    expect(parseSdp(chromiumOffer([HOST_V4, HOST_MDNS, HOST_V6, TCP, SRFLX]))).toEqual({
      ...base,
      candidates: [
        { address: '192.168.1.20', port: 37071 },
        { address: 'c55057fb-89ca-47ab-af7c-ce84e8236451.local', port: 53656 },
        { address: 'fe80::1c2d:3eff:fe4f:5a6b', port: 40000 },
      ],
    });
  });

  it('accepts a description without candidates', () => {
    expect(parseSdp(chromiumOffer([]))?.candidates).toEqual([]);
  });

  it('returns null without fingerprint or credentials', () => {
    expect(parseSdp('v=0\r\n')).toBeNull();
    expect(parseSdp(chromiumOffer([HOST_V4]).replace('a=ice-pwd:', 'a=x:'))).toBeNull();
  });
});

describe('packHandshake / unpackHandshake', () => {
  it('round-trips IPv4, mDNS and IPv6 candidates', () => {
    const description = parseSdp(chromiumOffer([HOST_V4, HOST_MDNS, HOST_V6]));
    const packed = packHandshake(description!);
    expect(packed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(unpackHandshake(packed!)).toEqual(description);
  });

  it('packs one IPv4 candidate into fewer than 100 characters', () => {
    expect(packHandshake(base)!.length).toBeLessThan(100);
  });

  it('keeps only the first candidates', () => {
    const candidates = Array.from({ length: 6 }, (_, i) => ({ address: `10.0.0.${i}`, port: 1 }));
    const unpacked = unpackHandshake(packHandshake({ ...base, candidates })!);
    expect(unpacked?.candidates).toEqual(candidates.slice(0, MAX_PACKED_CANDIDATES));
  });

  it('refuses values that could inject SDP lines', () => {
    expect(packHandshake({ ...base, ufrag: 'ab\r\na=evil' })).toBeNull();
    expect(packHandshake({ ...base, pwd: 'short' })).toBeNull();
    expect(packHandshake({ ...base, fingerprint: 'zz' })).toBeNull();
    expect(
      packHandshake({ ...base, candidates: [{ address: 'evil.example', port: 1 }] }),
    ).toBeNull();
    expect(packHandshake({ ...base, candidates: [{ address: '1.2.3.4', port: 0 }] })).toBeNull();
  });

  it('returns null for malformed input', () => {
    const packed = packHandshake(base)!;
    expect(unpackHandshake('')).toBeNull();
    expect(unpackHandshake('not base64 !')).toBeNull();
    expect(unpackHandshake(packed.slice(0, -4))).toBeNull();
    expect(unpackHandshake(`${packed}AAAA`)).toBeNull();
    expect(unpackHandshake(`Ag${packed.slice(2)}`)).toBeNull(); // version 2
  });
});

describe('buildSdp', () => {
  it('rebuilds an SDP that parses back to the same description', () => {
    const description = parseSdp(chromiumOffer([HOST_V4, HOST_MDNS]))!;
    const sdp = buildSdp(description, 'offer');
    expect(parseSdp(sdp)).toEqual(description);
    expect(sdp).toContain(`a=fingerprint:sha-256 ${FINGERPRINT}\r\n`);
    expect(sdp).toContain('a=setup:actpass\r\n');
    expect(sdp).toContain('m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n');
  });

  it('gives the answerer the active DTLS role', () => {
    expect(buildSdp({ ...base, candidates: [] }, 'answer')).toContain('a=setup:active\r\n');
  });
});
