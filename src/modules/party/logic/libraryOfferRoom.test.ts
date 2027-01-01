import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { createMemoryTransport } from '../../room-game/roomTransport';
import { generateSealKeyPair, packPublicKey, SealChannel } from '../../room-game/sealed';
import { sentState } from './libraryOffer';
import {
  createLibraryOfferRoom,
  OFFER_REPEAT_MS,
  type LibraryOfferDeps,
  type LibraryOfferRoom,
} from './libraryOfferRoom';

const NOW = 1_000_000;
const CODE = 'secretcode';
const ADDRESS = '192.168.1.2:3000';

let rooms: LibraryOfferRoom[] = [];
beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }));
afterEach(() => {
  rooms.forEach((room) => room.close());
  rooms = [];
  vi.useRealTimers();
});

/** Lets the sealing and opening of both sides finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

async function party() {
  const transport = createMemoryTransport();
  const wire: unknown[] = [];
  transport.subscribe('offer_R', (m) => wire.push(m));

  const share = { active: false, joined: false };
  const api = {
    openShare: vi.fn(async () => {
      share.active = true;
      return { code: CODE, codeExpiresAt: NOW + 600_000, expiresAt: NOW + 7e6, address: ADDRESS };
    }),
    closeShare: vi.fn(async () => {
      share.active = false;
      return shareStatus();
    }),
    shareStatus: vi.fn(async () => shareStatus()),
    pullStatus: vi.fn(async () => ({ connected: false, source: null, running: false, items: [] })),
    connect: vi.fn(async () => {
      share.joined = true;
      return { connected: true, source: null, running: false, items: [] };
    }),
  };
  const shareStatus = () => ({
    active: share.active,
    expiresAt: share.active ? NOW + 7e6 : null,
    codePending: share.active && !share.joined,
    peer: share.joined ? { name: 'n', address: 'a', since: NOW } : null,
    address: ADDRESS,
  });

  const keys: Record<string, string> = {};
  const device = async (myId: string): Promise<LibraryOfferRoom> => {
    const pair = await generateSealKeyPair();
    keys[myId] = await packPublicKey(pair.publicKey);
    const sealing = new SealChannel(true, Promise.resolve(pair));
    const deps: LibraryOfferDeps = {
      transport,
      myId,
      hostId: () => 'host',
      keyOf: (id) => keys[id],
      seal: (key, value) => sealing.sealForDevice(key, value),
      open: (key, box) => sealing.openFromDevice(key, box),
      api,
      now: () => NOW,
    };
    const room = createLibraryOfferRoom('R', deps);
    rooms.push(room);
    return room;
  };
  const host = await device('host');
  const guest = await device('guest');
  const other = await device('other');
  return { host, guest, other, api, wire, keys, share };
}

const stateOf = (room: LibraryOfferRoom) => sentState(room.offers().sent!, NOW);

describe('a library offer in a room', () => {
  it('reaches only its guest, and code and address never travel readable', async () => {
    const { host, guest, other, api, wire } = await party();
    await host.offer('guest');
    await settle();
    expect(api.openShare).toHaveBeenCalledWith(false);
    expect(guest.offers().received).toMatchObject({ address: ADDRESS, code: CODE });
    expect(other.offers().received).toBeNull();
    expect(stateOf(host)).toBe('seen');
    expect(JSON.stringify(wire)).not.toContain(CODE);
    expect(JSON.stringify(wire)).not.toContain(ADDRESS);
  });

  it('connects the own host on "Look" and tells the owner', async () => {
    const { host, guest, api } = await party();
    await host.offer('guest');
    await settle();
    expect(await guest.look()).toBe(true);
    expect(api.connect).toHaveBeenCalledWith(ADDRESS, CODE);
    await settle();
    expect(stateOf(host)).toBe('opened');
    await vi.advanceTimersByTimeAsync(OFFER_REPEAT_MS);
    await settle();
    expect(stateOf(host)).toBe('joined');
    expect(guest.offers().received).toBeNull();
  });

  it('says why "Look" failed and keeps the offer', async () => {
    const { host, guest, api } = await party();
    await host.offer('guest');
    await settle();
    api.pullStatus.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await guest.look()).toBe(false);
    expect(guest.offers().received?.failure?.why).toBe('ownHostDown');
    api.connect.mockRejectedValueOnce(
      new CompanionRequestError(400, 'words', 'HTTP 400', 'other_unreachable'),
    );
    expect(await guest.look()).toBe(false);
    expect(guest.offers().received?.failure?.why).toBe('unreachable');
  });

  it('closes the share on "Not now" and does not ask again', async () => {
    const { host, guest, api } = await party();
    await host.offer('guest');
    await settle();
    guest.dismiss();
    await settle();
    expect(stateOf(host)).toBe('declined');
    expect(api.closeShare).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(OFFER_REPEAT_MS * 2);
    await settle();
    expect(guest.offers().received).toBeNull();
  });

  it('takes a withdrawn offer back', async () => {
    const { host, guest, api } = await party();
    await host.offer('guest');
    await settle();
    await host.withdraw();
    await settle();
    expect(api.closeShare).toHaveBeenCalled();
    expect(host.offers().sent).toBeNull();
    expect(guest.offers().received?.withdrawn).toBe(true);
    expect(await guest.look()).toBe(false);
  });

  it('sends the offer again, so a guest that missed it gets it', async () => {
    const { host, guest, keys } = await party();
    const key = keys.host;
    delete keys.host; // the guest does not know the host's key yet
    await host.offer('guest');
    await settle();
    expect(guest.offers().received).toBeNull();
    keys.host = key;
    await vi.advanceTimersByTimeAsync(OFFER_REPEAT_MS);
    await settle();
    expect(guest.offers().received?.code).toBe(CODE);
  });

  it('keeps a share a device has joined until the host says to end it', async () => {
    const { host, guest, api } = await party();
    await host.offer('guest');
    await settle();
    await guest.look();
    expect(await host.offer('other')).toEqual({ joined: 'n' });
    expect(api.openShare).toHaveBeenCalledTimes(1);
    expect(api.closeShare).not.toHaveBeenCalled();
    await host.offer('other', true);
    expect(api.openShare).toHaveBeenCalledTimes(2);
  });

  it('offers nothing to a device without a key', async () => {
    const { host, api, keys } = await party();
    delete keys.guest;
    await host.offer('guest');
    expect(api.openShare).not.toHaveBeenCalled();
    expect(host.offers().sent).toBeNull();
  });
});
