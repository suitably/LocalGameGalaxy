/** Who counts as a player of the room when another device claims to be them (#1228). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionStorageSafe, STORAGE_PREFIXES } from '../../../lib/storage';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { retainRoomPeer } from '../../room-game';
import { partyDeviceKeys } from './partyDeviceKeys';
import { PartyTestDevice } from '../testing/partyTestDevice';
import { universalPartyManager as manager } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

let end = () => {};
afterEach(() => end());

/** This device hosts `roomId`; `ping` is a signed ping of the device `tag` as player `id`. */
async function host(roomId: string, devices = new Map<string, PartyTestDevice>()) {
  fakeBroker.reset();
  manager.createParty('Hostina', roomId);
  const setKnownKeys = vi.fn();
  retainRoomPeer(`game-${roomId}`, roomId, () => ({ stop: () => {}, setKnownKeys }));
  for (const tag of ['a', 'b', 'x'])
    if (!devices.has(tag)) devices.set(tag, await PartyTestDevice.open(fakeBroker, roomId, tag));
  const ping = (id: string, tag: string, name = id, options = {}) =>
    devices.get(tag)!.ping({ as: id, player: { name }, ...options });
  const key = (tag: string) => devices.get(tag)!.identity.seal;
  end = () => {
    partyDeviceKeys.forgetMembers(roomId);
    manager.leaveParty(roomId);
    devices.forEach((d) => d.close());
  };
  const keys = () => setKnownKeys.mock.lastCall?.[0] as Record<string, string>;
  /** The device `tag` answers this one's question for its signing key. */
  const vouch = (tag: string) => {
    const me = manager.getMyPlayerId();
    return devices.get(tag)!.vouch(me, partyDeviceKeys.keyOf(roomId, me)!, { as: 'ben' });
  };
  return { ping, keys, key, vouch, devices };
}
const nameOf = (id: string) => manager.getRoomState()?.players.find((p) => p.id === id)?.name;

describe('a second device that claims to be a player', () => {
  it('changes no key; the host is asked, and what it allows counts', async () => {
    const { ping, keys, key } = await host('DEVICES1');
    await ping('ben', 'b');
    expect(keys()).toMatchObject({ ben: key('b') });
    expect(manager.unknownDevices('DEVICES1')).toEqual([]);

    await ping('ben', 'x');
    expect(keys()).toMatchObject({ ben: key('b') });
    const [asked] = manager.unknownDevices('DEVICES1');
    expect(asked).toEqual({ id: 'ben', name: 'ben', key: key('x') });

    manager.decideDevice('DEVICES1', asked, true);
    expect(manager.unknownDevices('DEVICES1')).toEqual([]);
    expect(keys()).toMatchObject({ ben: key('x') });
  });

  it('is not asked about again once it was turned down', async () => {
    const { ping, keys, key } = await host('DEVICES2');
    await ping('ben', 'b');
    await ping('ben', 'x');
    manager.decideDevice('DEVICES2', manager.unknownDevices('DEVICES2')[0], false);
    await ping('ben', 'x');
    expect(manager.unknownDevices('DEVICES2')).toEqual([]);
    expect(keys()).toMatchObject({ ben: key('b') });
  });

  it('a removed player is met anew', async () => {
    const { ping, keys, key } = await host('DEVICES4');
    await ping('ben', 'b');
    manager.removeFromParty('DEVICES4', 'ben');
    expect(keys()).not.toHaveProperty('ben');
    await ping('ben', 'x');
    expect(keys()).toMatchObject({ ben: key('x') });
  });
});

describe('an absent Stammtisch member (Q47)', () => {
  it('is not here because another device says so, also on another evening', async () => {
    const room = 'DEVICES5';
    const first = await host(room);
    manager.markStammtisch(room, 'Friday');
    partyDeviceKeys.keepMembers(room, manager.getMyPlayerId());
    await first.ping('ben', 'b', 'Ben');
    expect(manager.isPresent('ben')).toBe(true);
    const members = partyDeviceKeys.all(room);
    manager.leaveParty(room);

    // Another evening: only the saved keys are left.
    const { ping, keys, key } = await host(room, first.devices);
    manager.markStammtisch(room, 'Friday');
    expect(keys()).toMatchObject({ ben: members.ben });
    await ping('ben', 'x', 'Not Ben');
    expect(manager.isPresent('ben')).toBe(false);
    expect(nameOf('ben')).not.toBe('Not Ben');
    expect(keys()).toMatchObject({ ben: key('b') });

    await ping('ben', 'b', 'Ben');
    expect(manager.isPresent('ben')).toBe(true);
  });

  it('comes back with a new device once the host allows it', async () => {
    const room = 'DEVICES6';
    const { ping, key, vouch } = await host(room);
    manager.markStammtisch(room, 'Friday');
    partyDeviceKeys.keepMembers(room, manager.getMyPlayerId());
    partyDeviceKeys.learn(room, 'ben', key('b'));
    await ping('ben', 'x', 'Ben');
    expect([manager.isPresent('ben'), nameOf('ben')]).toEqual([false, undefined]);
    const [asked] = manager.unknownDevices(room);
    expect(asked).toMatchObject({ id: 'ben', name: 'Ben' });
    manager.decideDevice(room, asked, true);
    // Which signing key belongs to it only the allowed device can say.
    await ping('ben', 'x', 'Ben');
    expect(nameOf('ben')).toBeUndefined();
    await vouch('x');
    await ping('ben', 'x', 'Ben');
    expect([manager.isPresent('ben'), nameOf('ben')]).toEqual([true, 'Ben']);
    // The old device is the unknown one now.
    await ping('ben', 'b', 'Ben');
    expect(manager.unknownDevices(room)).toHaveLength(1);
  });
});

it('a Stammtisch host with a new key keeps the room while nobody has decided', async () => {
  const room = 'DEVICES7';
  const { ping, key } = await host(room);
  manager.markStammtisch(room, 'Friday');
  partyDeviceKeys.learn(room, 'ben', key('b'));
  await ping('ben', 'b');
  // Ben hosts now; this device is a guest and next in line.
  const state = manager.getRoomState()!;
  sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${room}`);
  manager.publishPartyState({ ...state, hostId: 'ben', hostEpoch: (state.hostEpoch ?? 0) + 1 });
  await ping('ben', 'x');
  const realNow = Date.now.bind(Date);
  const later = realNow() + 60_000;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 60_000);
  try {
    await ping('ben', 'x');
    expect(manager.hostHeardAt(room)).toBeGreaterThanOrEqual(later);
    expect(manager.isPresent('ben')).toBe(false);
    const [asked] = manager.unknownDevices(room);
    // Turned down, its pings do not keep the room any longer.
    manager.decideDevice(room, asked, false);
    const heard = manager.hostHeardAt(room);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await ping('ben', 'x');
    expect(manager.hostHeardAt(room)).toBe(heard);
    // Allowed, the host was there all the time.
    partyDeviceKeys.forgetPlayer(room, 'ben');
    partyDeviceKeys.learn(room, 'ben', key('b'));
    await ping('ben', 'x');
    manager.decideDevice(room, manager.unknownDevices(room)[0], true);
    expect(manager.hostHeardAt(room)).toBeGreaterThanOrEqual(later);
    expect(manager.isPresent('ben')).toBe(true);
  } finally {
    clock.mockRestore();
  }
});

it('an unknown device posing as an absent member does not stop a takeover', async () => {
  const room = 'DEVICES9';
  const { ping, key } = await host(room);
  const me = manager.getMyPlayerId();
  manager.markStammtisch(room, 'Friday');
  // Anna sits before this device and is away; Ben hosts and goes silent.
  partyDeviceKeys.learn(room, 'anna', key('a'));
  const state = manager.getRoomState()!;
  const seat = (id: string, slot: number) => ({
    ...state.players[0],
    id,
    name: id,
    slot,
    isHost: id === 'ben',
  });
  sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${room}`);
  manager.publishPartyState({
    ...state,
    hostId: 'ben',
    hostEpoch: (state.hostEpoch ?? 0) + 1,
    players: [seat('ben', 0), seat('anna', 1), seat(me, 2)],
  });
  await ping('ben', 'b');
  const realNow = Date.now.bind(Date);
  let ahead = 0;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + ahead);
  try {
    // Pings all the time, so this device was not cut off itself.
    for (ahead = 3000; ahead <= 60_000; ahead += 3000) await ping('anna', 'x');
    await vi.waitFor(() => expect(manager.getRoomState()?.hostId).toBe(me), { timeout: 8000 });
    // Hosting now, this device is asked about her.
    expect(manager.unknownDevices(room)).toMatchObject([{ id: 'anna', key: key('x') }]);
  } finally {
    clock.mockRestore();
  }
}, 15_000);
