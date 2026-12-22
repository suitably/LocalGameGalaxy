/**
 * The room of a party manager test, with other devices in it [ID: MODULES-PARTY-TEST-ROOM]
 *
 * The test mocks `mqtt` with `fakeMqttModule` and calls `begin` and `end` around each case.
 */
import { vi } from 'vitest';
import { ensureRoomKey } from '../../sync/roomKeys';
import { partyDeviceKeys } from '../logic/partyDeviceKeys';
import {
  universalPartyManager as manager,
  type PartyRoomState,
} from '../logic/universalPartyManager';
import { PartyTestDevice, type Broker } from './partyTestDevice';

let rooms = 0;
let broker: (Broker & { reset: () => void }) | null = null;
const open: PartyTestDevice[] = [];

/** A new room on the test's `fakeBroker`, with a fake clock; returns its code. */
export function begin(fakeBroker: Broker & { reset: () => void }): string {
  broker = fakeBroker;
  vi.useFakeTimers({ now: Date.now() + 1000 });
  fakeBroker.reset();
  const room = `MANAGER${++rooms}`;
  ensureRoomKey(room, 'session');
  return room;
}

export function end(room: string): void {
  partyDeviceKeys.forgetMembers(room);
  manager.leaveParty(room);
  open.splice(0).forEach((d) => d.close());
  vi.useRealTimers();
}

export async function deviceIn(room: string, id: string): Promise<PartyTestDevice> {
  if (!broker) throw new Error('Call begin() first.');
  const device = await PartyTestDevice.open(broker, room, id);
  open.push(device);
  return device;
}

/** The room as the device under test knows it. */
export const now = () => manager.getRoomState()!;

export const player = (id: string, slot: number) => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: slot === 0,
  score: 0,
  joinedAt: 1,
  slot,
});

export const lobbyOf = (
  roomId: string,
  hostId: string,
  hostEpoch: number,
  ids: string[],
): PartyRoomState => ({
  roomId,
  hostId,
  hostEpoch,
  status: 'lobby',
  statusAt: 5,
  activeGame: null,
  players: ids.map(player),
  updatedAt: 1,
});

/** Lets time pass; `pings` are sent every 3 s. */
export async function pass(seconds: number, pings: () => Promise<unknown> = async () => {}) {
  for (let s = 0; s < seconds; s += 3) {
    await vi.advanceTimersByTimeAsync(3000);
    await pings();
  }
}
