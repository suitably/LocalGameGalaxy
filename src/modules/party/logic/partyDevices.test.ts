/** The devices of a room without a party manager around them (#2603). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { partyDeviceKeys } from './partyDeviceKeys';
import { PartyDevices, type RoomView } from './partyDevices';
import type { PartyRoomState } from './universalPartyManager';

const setKnownKeys = vi.hoisted(() => vi.fn());
vi.mock('../../room-game', () => ({ setKnownKeys }));

const ROOM = 'DEVROOM';
/** Shaped like a packed public key; each letter is another device. */
const keyOf = (letter: string) => `${letter.repeat(43)}.${letter.repeat(43)}`;

function open(hostId: string, isUnsettled = false) {
  const players = [{ id: 'ben', name: 'Ben' }];
  const room = {
    myId: () => 'me',
    lastStateOf: () => ({ roomId: ROOM, hostId, players }) as PartyRoomState,
    isUnsettled: () => isUnsettled,
    heardAsHost: vi.fn<RoomView['heardAsHost']>(),
    onChange: vi.fn<RoomView['onChange']>(),
  };
  return { room, devices: new PartyDevices(room) };
}

beforeEach(() => {
  setKnownKeys.mockClear();
  partyDeviceKeys.forget(ROOM);
  partyDeviceKeys.learn(ROOM, 'ben', keyOf('B'));
  partyDeviceKeys.learn(ROOM, 'ben', keyOf('X'));
});

describe('the devices of a room', () => {
  it('asks the host about every player, a guest only about the host', () => {
    const asked = { id: 'ben', name: 'Ben', key: keyOf('X') };
    expect(open('me').devices.unknown(ROOM)).toEqual([asked]);
    expect(open('ben').devices.unknown(ROOM)).toEqual([asked]);
    expect(open('cleo').devices.unknown(ROOM)).toEqual([]);
  });

  it('counts the last ping of a device that is let in, and shares its key', () => {
    const { room, devices } = open('ben');
    devices.heardForeign(ROOM, 'ben', 'Ben', 'page1', 1000);
    room.heardAsHost.mockClear();
    devices.decide(ROOM, devices.unknown(ROOM)[0], true);
    expect(room.heardAsHost).toHaveBeenCalledExactlyOnceWith('ben', 1000, 'page1');
    expect(setKnownKeys).toHaveBeenLastCalledWith(ROOM, { ben: keyOf('X') });
    expect(room.onChange).toHaveBeenCalledOnce();
  });

  it('does not count the ping of a device that is turned down', () => {
    const { room, devices } = open('ben');
    devices.heardForeign(ROOM, 'ben', 'Ben', 'page1', 1000);
    room.heardAsHost.mockClear();
    devices.decide(ROOM, devices.unknown(ROOM)[0], false);
    expect(room.heardAsHost).not.toHaveBeenCalled();
    expect(setKnownKeys).toHaveBeenLastCalledWith(ROOM, { ben: keyOf('B') });
  });

  it('shares no key while it is open whom this device follows', () => {
    open('ben', true).devices.shareKeys(ROOM);
    expect(setKnownKeys).toHaveBeenLastCalledWith(ROOM, {});
  });

  it('names an old app until it is silent for 90 s, signs, or another room is opened', () => {
    const { devices } = open('me');
    devices.heardOldApp('ida', 'Ida', 1000);
    expect(devices.outdatedApps(90_999, () => false)).toEqual(['Ida']);
    expect(devices.outdatedApps(91_000, () => false)).toEqual([]);
    expect(devices.outdatedApps(2000, () => true)).toEqual([]);
    devices.clear();
    expect(devices.outdatedApps(2000, () => false)).toEqual([]);
  });
});
