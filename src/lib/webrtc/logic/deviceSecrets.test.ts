import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../storage';
import {
  claimDevice,
  HOST_DEVICE_ID,
  MAX_KNOWN_DEVICES,
  MAX_PARTY_SECRETS,
  parseSecret,
  partySecret,
} from './deviceSecrets';

const MINE = '1'.repeat(32);
const THEIRS = '2'.repeat(32);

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
    storage.set(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES, `[null,["P/d"],["P/d","${MINE}"]]`);
    expect(claimDevice('P', 'd', MINE)).toBe('known');
  });

  it.each([undefined, 7, '', 'A'.repeat(32), '1'.repeat(33)])('takes %s for no secret', (value) => {
    expect(parseSecret(value)).toBeUndefined();
  });
});
