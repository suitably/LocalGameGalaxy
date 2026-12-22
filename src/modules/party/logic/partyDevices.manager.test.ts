/** Who counts as a player of the room when another device claims to be them (#1228). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionStorageSafe, STORAGE_PREFIXES } from '../../../lib/storage';
import { MqttMailboxService } from '../../sync';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { getRoomKey } from '../../sync/roomKeys';
import { retainRoomPeer } from '../../room-game';
import { partyDeviceKeys } from './partyDeviceKeys';
import { universalPartyManager as manager, type PartySyncEnvelope } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const key = (c: string) => `${c.repeat(43)}.${c.repeat(43)}`;
let end = () => {};
afterEach(() => end());

/** This device hosts `roomId`; `ping` is a presence message from any device of the room. */
function host(roomId: string) {
  const topic = `lgg/party/party_${roomId}`;
  fakeBroker.reset();
  manager.createParty('Hostina', roomId);
  const setKnownKeys = vi.fn();
  retainRoomPeer(`game-${roomId}`, roomId, () => ({ stop: () => {}, setKnownKeys }));
  const other = new MqttMailboxService<PartySyncEnvelope>({
    topicPrefix: 'lgg/party',
    keyFor: () => getRoomKey(roomId),
  });
  const heard = vi.spyOn(partyDeviceKeys, 'learn');
  const ping = async (id: string, sealKey?: string, name = id) => {
    const player = { id, name, avatarColor: '#000', isHost: false, score: 0, joinedAt: Date.now() };
    const before = fakeBroker.on(topic).length;
    heard.mockClear();
    await other.publish(`party_${roomId}`, { type: 'PARTY_PRESENCE', roomId, player, sealKey });
    await vi.waitFor(() => {
      const sent = fakeBroker.on(topic).slice(before);
      sent.forEach((m) => fakeBroker.deliver(topic, m.payload));
      expect(heard).toHaveBeenCalledWith(roomId, id, sealKey);
    });
  };
  end = () => {
    heard.mockRestore();
    partyDeviceKeys.forgetMembers(roomId);
    manager.leaveParty(roomId);
    other.disconnect();
  };
  return { ping, keys: () => setKnownKeys.mock.lastCall?.[0] as Record<string, string> };
}
const nameOf = (id: string) => manager.getRoomState()?.players.find((p) => p.id === id)?.name;

describe('a second device that claims to be a player', () => {
  it('changes no key; the host is asked, and what it allows counts', async () => {
    const { ping, keys } = host('DEVICES1');
    await ping('ben', key('b'));
    expect(keys()).toMatchObject({ ben: key('b') });
    expect(manager.unknownDevices('DEVICES1')).toEqual([]);

    await ping('ben', key('x'));
    expect(keys()).toMatchObject({ ben: key('b') });
    const [asked] = manager.unknownDevices('DEVICES1');
    expect(asked).toEqual({ id: 'ben', name: 'ben', key: key('x') });

    manager.decideDevice('DEVICES1', asked, true);
    expect(manager.unknownDevices('DEVICES1')).toEqual([]);
    expect(keys()).toMatchObject({ ben: key('x') });
  });

  it('is not asked about again once it was turned down', async () => {
    const { ping, keys } = host('DEVICES2');
    await ping('ben', key('b'));
    await ping('ben', key('x'));
    manager.decideDevice('DEVICES2', manager.unknownDevices('DEVICES2')[0], false);
    await ping('ben', key('x'));
    expect(manager.unknownDevices('DEVICES2')).toEqual([]);
    expect(keys()).toMatchObject({ ben: key('b') });
  });

  it('a game page hears keys too, but only for players of the room', async () => {
    const { ping, keys } = host('DEVICES3');
    await ping('ben');
    manager.learnDeviceKey('DEVICES3', 'ben', key('b'));
    manager.learnDeviceKey('DEVICES3', 'stranger', key('s'));
    expect(keys()).toMatchObject({ ben: key('b') });
    expect(keys()).not.toHaveProperty('stranger');
    manager.learnDeviceKey('DEVICES3', 'ben', key('x'));
    expect(manager.unknownDevices('DEVICES3')).toHaveLength(1);
  });

  it('a removed player is met anew', async () => {
    const { ping, keys } = host('DEVICES4');
    await ping('ben', key('b'));
    manager.removeFromParty('DEVICES4', 'ben');
    expect(keys()).not.toHaveProperty('ben');
    await ping('ben', key('x'));
    expect(keys()).toMatchObject({ ben: key('x') });
  });
});

describe('an absent Stammtisch member (Q47)', () => {
  it('is not here because another device says so, also on another evening', async () => {
    const room = 'DEVICES5';
    const first = host(room);
    manager.markStammtisch(room, 'Friday');
    partyDeviceKeys.keepMembers(room, manager.getMyPlayerId());
    await first.ping('ben', key('b'), 'Ben');
    expect(manager.isPresent('ben')).toBe(true);
    const members = partyDeviceKeys.all(room);
    manager.leaveParty(room);

    // Another evening: only the saved keys are left.
    const { ping, keys } = host(room);
    manager.markStammtisch(room, 'Friday');
    expect(keys()).toMatchObject({ ben: members.ben });
    await ping('ben', key('x'), 'Not Ben');
    expect(manager.isPresent('ben')).toBe(false);
    expect(nameOf('ben')).not.toBe('Not Ben');
    expect(keys()).toMatchObject({ ben: key('b') });
    // A ping without any key is no proof either.
    await ping('ben', undefined, 'Not Ben');
    expect(manager.isPresent('ben')).toBe(false);

    await ping('ben', key('b'), 'Ben');
    expect(manager.isPresent('ben')).toBe(true);
  });

  it('comes back with a new device once the host allows it', async () => {
    const room = 'DEVICES6';
    const { ping } = host(room);
    manager.markStammtisch(room, 'Friday');
    partyDeviceKeys.keepMembers(room, manager.getMyPlayerId());
    partyDeviceKeys.learn(room, 'ben', key('b'));
    await ping('ben', key('x'), 'Ben');
    expect([manager.isPresent('ben'), nameOf('ben')]).toEqual([false, undefined]);
    const [asked] = manager.unknownDevices(room);
    expect(asked).toMatchObject({ id: 'ben', name: 'Ben' });
    manager.decideDevice(room, asked, true);
    await ping('ben', key('x'), 'Ben');
    expect([manager.isPresent('ben'), nameOf('ben')]).toEqual([true, 'Ben']);
    // The old device is the unknown one now.
    await ping('ben', key('b'), 'Ben');
    expect(manager.unknownDevices(room)).toHaveLength(1);
  });
});

it('a Stammtisch host with a new key keeps the room while nobody has decided', async () => {
  const room = 'DEVICES7';
  const { ping } = host(room);
  manager.markStammtisch(room, 'Friday');
  partyDeviceKeys.learn(room, 'ben', key('b'));
  await ping('ben', key('b'));
  // Ben hosts now; this device is a guest and next in line.
  const state = manager.getRoomState()!;
  sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${room}`);
  manager.publishPartyState({ ...state, hostId: 'ben', hostEpoch: (state.hostEpoch ?? 0) + 1 });
  await ping('ben', key('x'));
  const realNow = Date.now.bind(Date);
  const later = realNow() + 60_000;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 60_000);
  try {
    await ping('ben', key('x'));
    expect(manager.hostHeardAt(room)).toBeGreaterThanOrEqual(later);
    expect(manager.isPresent('ben')).toBe(false);
    const [asked] = manager.unknownDevices(room);
    // Turned down, its pings do not keep the room any longer.
    manager.decideDevice(room, asked, false);
    await ping('ben', key('x'));
    expect(manager.hostHeardAt(room)).toBeLessThan(later);
    // Allowed, the host was there all the time.
    partyDeviceKeys.forgetPlayer(room, 'ben');
    partyDeviceKeys.learn(room, 'ben', key('b'));
    await ping('ben', key('x'));
    manager.decideDevice(room, manager.unknownDevices(room)[0], true);
    expect(manager.hostHeardAt(room)).toBeGreaterThanOrEqual(later);
    expect(manager.isPresent('ben')).toBe(true);
  } finally {
    clock.mockRestore();
  }
});

it('the first ping already carries the key of the device', async () => {
  // A player whose key is not loaded yet.
  manager.adoptPlayerId('newcomer');
  const publish = vi.spyOn(MqttMailboxService.prototype, 'publish');
  const { ping } = host('DEVICES8');
  await vi.waitFor(() => {
    const pings = publish.mock.calls
      .map(([, message]) => message as PartySyncEnvelope)
      .filter((m) => m.type === 'PARTY_PRESENCE');
    expect(pings.length).toBeGreaterThan(0);
    expect(pings[0]).toHaveProperty('sealKey');
  });
  publish.mockRestore();
  await ping('ben', key('b'));
});

it('an unknown device posing as an absent member does not stop a takeover', async () => {
  const room = 'DEVICES9';
  const { ping } = host(room);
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
  await ping('ben', key('b'));
  const realNow = Date.now.bind(Date);
  let ahead = 0;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + ahead);
  try {
    // Pings all the time, so this device was not cut off itself.
    for (ahead = 3000; ahead <= 60_000; ahead += 3000) await ping('anna', key('x'));
    await vi.waitFor(() => expect(manager.getRoomState()?.hostId).toBe(me), { timeout: 8000 });
    // Hosting now, this device is asked about her.
    expect(manager.unknownDevices(room)).toMatchObject([{ id: 'anna', key: key('x') }]);
  } finally {
    clock.mockRestore();
  }
}, 15_000);
