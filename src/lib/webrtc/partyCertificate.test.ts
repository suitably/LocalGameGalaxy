import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CERTIFICATE_TIMEOUT_MS,
  MAX_PARTY_CERTIFICATES,
  partyCertificate,
} from './partyCertificate';

const DAY = 24 * 60 * 60 * 1000;
let made = 0;
let lifetime = 365 * DAY;

/**
 * Certificates with their own number, which offers name. A boxed number survives IndexedDB, but
 * like a real certificate not a copy made field by field, as Dexie makes them for its cache.
 */
class FakeConnection {
  static generateCertificate = vi.fn(async () => ({
    expires: Date.now() + lifetime,
    key: Object(++made) as number,
  }));
  private readonly hex: string;
  constructor({ certificates }: { certificates: { key: number }[] }) {
    this.hex = certificates[0].key.toString(16).padStart(64, '0');
  }
  createDataChannel() {}
  createOffer = async () => ({
    sdp: `v=0\r\na=fingerprint:sha-256 ${this.hex.match(/../g)!.join(':')}\r\n`,
  });
  close() {}
}

const fingerprint = async (partyId: string) => (await partyCertificate(partyId))?.fingerprint;

beforeEach(async () => {
  await Dexie.delete('lgg_party_certificates');
  lifetime = 365 * DAY;
  vi.stubGlobal('RTCPeerConnection', FakeConnection);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('partyCertificate', () => {
  it('stays the same for a party, also for calls at the same time', async () => {
    const [a, again, b] = await Promise.all(['A', 'A', 'B'].map(fingerprint));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(again).toBe(a);
    expect(b).not.toBe(a);
    for (let i = 0; i < 3; i++) expect(await fingerprint('A')).toBe(a);
  });

  it('is renewed on its last day', async () => {
    lifetime = DAY / 2;
    const old = await fingerprint('RENEWED');
    lifetime = 365 * DAY;
    const renewed = await fingerprint('RENEWED');
    expect(renewed).not.toBe(old);
    expect(await fingerprint('RENEWED')).toBe(renewed);
  });

  it('forgets the party longest not visited', async () => {
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 1000));
    const [a, b] = [await fingerprint('A'), await fingerprint('B')];
    await fingerprint('A');
    for (let i = 0; i < MAX_PARTY_CERTIFICATES - 1; i++) await fingerprint(`P${i}`);
    expect(await fingerprint('A')).toBe(a);
    expect(await fingerprint('B')).not.toBe(b);
  });

  it('is null where the browser cannot make, keep or hand out one', async () => {
    vi.stubGlobal('RTCPeerConnection', undefined);
    expect(await partyCertificate('NO-WEBRTC')).toBeNull();

    vi.stubGlobal('RTCPeerConnection', FakeConnection);
    FakeConnection.generateCertificate.mockReturnValueOnce(new Promise(() => {}));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const waiting = partyCertificate('SILENT');
    await vi.advanceTimersByTimeAsync(CERTIFICATE_TIMEOUT_MS);
    expect(await waiting).toBeNull();
  });
});
