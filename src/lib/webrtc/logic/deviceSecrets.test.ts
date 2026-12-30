import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../storage';
import {
  claimDevice,
  hashSecret,
  HOST_DEVICE_ID,
  MAX_KNOWN_DEVICES,
  MAX_PARTY_SECRETS,
  linkProof,
  parseSecret,
  trackerProof,
  type DeviceProof,
} from './deviceSecrets';

const partySecret = (partyId: string) => linkProof(partyId, CERT).secret!;
const MINE = { secret: '1'.repeat(32) };
const THEIRS = { secret: '2'.repeat(32) };
const [CERT, OTHER_CERT] = ['c'.repeat(64), 'd'.repeat(64)];

beforeEach(() => {
  storage.remove(STORAGE_KEYS.WEBRTC_PARTY_SECRETS);
  storage.remove(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES);
});

describe('partySecret', () => {
  it('stays the same for a party and tells one host nothing about another', () => {
    const secret = partySecret('A');
    expect(parseSecret(secret)).toBe(secret);
    expect(partySecret('B')).not.toBe(secret);
    expect(partySecret('A')).toBe(secret);
  });

  it('forgets the party longest not visited', () => {
    const [a, b] = [partySecret('A'), partySecret('B')];
    partySecret('A');
    for (let i = 0; i < MAX_PARTY_SECRETS - 1; i++) partySecret(`P${i}`);
    expect(partySecret('A')).toBe(a);
    expect(partySecret('B')).not.toBe(b);
  });
});

describe('claimDevice', () => {
  it('keeps an id for the first phone that proves it', () => {
    expect(claimDevice('P', 'd', MINE)).toBe('new');
    expect(claimDevice('P', 'd', MINE)).toBe('known');
    expect(claimDevice('P', 'd', THEIRS)).toBe('refused');
    expect(claimDevice('P', 'd')).toBe('refused');
    expect(claimDevice('P', 'd', MINE)).toBe('known');
  });

  it('meets the phone anew under another party code, where its secret is another one', () => {
    claimDevice('P', 'd', MINE);
    expect(claimDevice('Q', 'd', THEIRS)).toBe('new');
    expect(claimDevice('P', 'd', MINE)).toBe('known');
  });

  it('a phone without a secret is new every time, and only for an id nobody proved', () => {
    expect(claimDevice('P', 'old')).toBe('new');
    expect(claimDevice('P', 'old')).toBe('new');
    expect(claimDevice('P', 'old', MINE)).toBe('new');
    expect(claimDevice('P', 'old')).toBe('refused');
  });

  it("refuses the host's own address", () => {
    expect(claimDevice('P', HOST_DEVICE_ID, MINE)).toBe('refused');
  });

  it('is new again, so without its role, once pushed out by many others', () => {
    claimDevice('P', 'd', MINE);
    for (let i = 0; i < MAX_KNOWN_DEVICES; i++) claimDevice('P', `x${i}`, THEIRS);
    expect(claimDevice('P', 'd', THEIRS)).toBe('new');
  });

  it('survives damaged storage', () => {
    storage.set(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES, '{"a":1}');
    expect(claimDevice('P', 'd', MINE)).toBe('new');
    const known = `["P/d","${hashSecret(MINE.secret)}",null]`;
    storage.set(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES, `[null,["P/d"],["P/d",7,null],${known}]`);
    expect(claimDevice('P', 'd', MINE)).toBe('known');
  });

  it('starts over with what #2190 stored, which was the secret itself', () => {
    storage.setJson(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES, [['P/d', MINE.secret]]);
    expect(claimDevice('P', 'd', MINE)).toBe('new');
    expect(claimDevice('P', 'd', MINE)).toBe('known');
    expect(storage.get(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES)).not.toContain(MINE.secret);
  });

  it.each([undefined, 7, '', 'A'.repeat(32), '1'.repeat(33)])('takes %s for no secret', (value) => {
    expect(parseSecret(value)).toBeUndefined();
  });
});

describe('hashSecret', () => {
  it('is SHA-256', () => {
    expect(hashSecret('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('a phone with a certificate (#2214)', () => {
  let overTracker: DeviceProof;
  beforeEach(() => {
    overTracker = trackerProof('P', CERT);
  });

  it('keeps its secret from whoever answers on the tracker', () => {
    const secret = partySecret('P');
    expect(trackerProof('P', CERT)).toEqual({ secretHash: hashSecret(secret), certificate: CERT });
    expect(trackerProof('P', undefined)).toEqual({ secret }); // nothing else to prove itself with
  });

  it('is known by the certificate of its connection, not by naming it', () => {
    expect(claimDevice('P', 'd', overTracker, CERT)).toBe('new');
    expect(claimDevice('P', 'd', overTracker, CERT)).toBe('known');
    for (const connectedWith of [OTHER_CERT, undefined]) {
      expect(claimDevice('P', 'd', overTracker, connectedWith)).toBe('refused');
    }
    expect(claimDevice('P', 'd', { ...overTracker, certificate: undefined }, CERT)).toBe('refused');
    expect(claimDevice('P', 'd', { ...overTracker, ...THEIRS }, OTHER_CERT)).toBe('refused');
  });

  it.each([true, false])('stays known between tracker and star (tracker first: %s)', (first) => {
    const claims = [
      () => claimDevice('P', 'd', trackerProof('P', CERT), CERT),
      () => claimDevice('P', 'd', linkProof('P', CERT)),
    ];
    if (!first) claims.reverse();
    expect([claims[0](), claims[1](), claims[0]()]).toEqual(['new', 'known', 'known']);
  });

  it('keeps its id when its certificate comes too late once, at the first visit or later', () => {
    const [none, withCertificate] = [undefined, CERT].map(
      (certificate) => () => claimDevice('P', 'd', trackerProof('P', certificate), certificate),
    );
    expect(none()).toBe('new');
    expect(withCertificate()).toBe('known');
    expect(none()).toBe('known');
    expect(withCertificate()).toBe('known');
    // The host met this phone over the star, still without a certificate
    expect(claimDevice('Q', 'd', linkProof('Q', undefined))).toBe('new');
    expect(claimDevice('Q', 'd', trackerProof('Q', CERT), CERT)).toBe('known');
  });

  it('lets nobody else in with a certificate once it comes without one', () => {
    const { secretHash } = trackerProof('P', CERT);
    const mixed = { secretHash, certificate: OTHER_CERT };
    expect(claimDevice('P', 'd', mixed, OTHER_CERT)).toBe('new');
    expect(claimDevice('P', 'd', trackerProof('P', undefined))).toBe('known');
    expect(claimDevice('P', 'd', mixed, OTHER_CERT)).toBe('refused');
  });

  it('shares its id with nobody who mixed its marks with their own', () => {
    // Over the tracker a false host learned both marks, and used the phone's id first
    const { secretHash } = trackerProof('P', CERT);
    const mixed = { secretHash, certificate: OTHER_CERT };
    expect(claimDevice('P', 'd', mixed, OTHER_CERT)).toBe('new');
    expect(claimDevice('P', 'd', linkProof('P', CERT))).toBe('new');
    expect(claimDevice('P', 'd', mixed, OTHER_CERT)).toBe('refused');

    expect(claimDevice('P', 'e', { ...THEIRS, certificate: CERT })).toBe('new');
    expect(claimDevice('P', 'e', trackerProof('P', CERT), CERT)).toBe('new');
    expect(claimDevice('P', 'e', { ...THEIRS, certificate: CERT })).toBe('refused');
  });
});
