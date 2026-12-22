/** How the room gets another host, and what a device needs for believing it (ADR-0017 §4). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_PREFIXES, sessionStorageSafe, storage } from '../../../lib/storage';
import { ensureRoomKey } from '../../sync/roomKeys';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { PartyTestDevice } from '../testing/partyTestDevice';
import { partyDeviceKeys } from './partyDeviceKeys';
import { universalPartyManager as manager, type PartyRoomState } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

let rooms = 0;
let room = '';
const open: PartyTestDevice[] = [];
const device = async (id: string) => {
  const d = await PartyTestDevice.open(fakeBroker, room, id);
  open.push(d);
  return d;
};
const now = () => manager.getRoomState()!;
const player = (id: string, slot: number) => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: slot === 0,
  score: 0,
  joinedAt: 1,
  slot,
});
async function pass(seconds: number, pings: () => Promise<unknown> = async () => {}) {
  for (let s = 0; s < seconds; s += 3) {
    await vi.advanceTimersByTimeAsync(3000);
    await pings();
  }
}
const lobby = (hostId: string, hostEpoch: number, ids: string[]): PartyRoomState => ({
  roomId: room,
  hostId,
  hostEpoch,
  status: 'lobby',
  statusAt: 5,
  activeGame: null,
  players: ids.map(player),
  updatedAt: 1,
});

/** What a device that can host with the host app announces. */
const JOIN = '192.168.1.20:47800:AbC-_0123456789';
/** Its host named player `id` as the backup. */
const backup = (state: PartyRoomState, id: string): PartyRoomState => ({
  ...state,
  players: state.players.map((p) =>
    p.id === id ? { ...p, hostJoin: JOIN, updatedAt: Date.now() } : p,
  ),
  standby: { id, epoch: state.hostEpoch ?? 0, at: 1 },
});

beforeEach(() => {
  vi.useFakeTimers({ now: Date.now() + 1000 });
  fakeBroker.reset();
  room = `CHANGE${++rooms}`;
  ensureRoomKey(room, 'session');
});
afterEach(() => {
  partyDeviceKeys.forgetMembers(room);
  manager.leaveParty(room);
  open.splice(0).forEach((d) => d.close());
  vi.useRealTimers();
});

describe('a guest', () => {
  async function guest() {
    const me = manager.getMyPlayerId();
    manager.joinParty(room, 'Me');
    const [anna, ben] = [await device('anna'), await device('ben')];
    const state = lobby('anna', 7, ['anna', 'ben', me]);
    await anna.state(state);
    await anna.pingAsHost(state);
    await ben.ping();
    return { me, anna, ben, state, taken: { ...state, hostId: 'ben', hostEpoch: 8 } };
  }

  it('a repeated state of the host is no news', async () => {
    const { anna, state } = await guest();
    const signed = await anna.state(state);
    const news = vi.fn();
    const stop = manager.onPartyUpdate(news);
    news.mockClear();
    await anna.raw({ ...signed });
    expect(news).not.toHaveBeenCalled();
    stop();
  });

  it('follows a handover signed by the host at once', async () => {
    const { anna, taken } = await guest();
    await anna.state(taken);
    expect(now()).toMatchObject({ hostId: 'ben', hostEpoch: 8 });
  });

  it('follows a takeover once it has not heard the host itself for 20 s', async () => {
    const { ben, taken } = await guest();
    await ben.state(taken);
    expect(now().hostId).toBe('anna');
    await pass(24, () => ben.pingAsHost(taken));
    expect(now()).toMatchObject({ hostId: 'ben', hostEpoch: 8 });
  });

  it('follows it at once when the host left or says that it follows somebody else', async () => {
    const { anna, ben, state, taken } = await guest();
    await ben.state(taken);
    await anna.ping({ host: { id: 'ben', epoch: 8 } });
    await pass(3);
    expect(now().hostId).toBe('ben');
    await ben.pingAsHost(taken, { leaving: Date.now() });
    expect(now().players.map((p) => p.id)).not.toContain('ben');
    await anna.state({ ...state, hostEpoch: 9 });
    expect(now().hostId).toBe('anna');
  });

  it('judges a claim again that was forgotten while its device was away', async () => {
    const { anna, ben, state, taken } = await guest();
    // A host that has no news repeats the same signed state.
    const signed = await ben.state(taken);
    await pass(18, () => anna.pingAsHost(state));
    await pass(24, async () => {
      await ben.pingAsHost(taken);
      await ben.raw({ ...signed });
    });
    expect(now().hostId).toBe('ben');
  });

  it('goes back with the device that replaced a host by mistake', async () => {
    const { anna, ben, state, taken } = await guest();
    await ben.state(taken);
    await pass(24, () => ben.pingAsHost(taken));
    expect(now().hostId).toBe('ben');
    await anna.pingAsHost(state);
    await anna.state(state);
    expect(now().hostId).toBe('ben');
    // An earlier change of the host says nothing about this one.
    await ben.ping({ host: { id: 'anna', epoch: 5 } });
    expect(now().hostId).toBe('ben');
    await ben.ping({ host: { id: 'anna', epoch: 7 } });
    expect(now()).toMatchObject({ hostId: 'anna', hostEpoch: 7 });
  });

  it('tells the host about itself by ping, and never states the room', async () => {
    const { anna, me } = await guest();
    const sent: { type?: string }[] = [];
    const { PartyWire } = await import('./partyWire');
    const publish = vi.spyOn(PartyWire.prototype, 'publish');
    manager.setHelpers(room, 'all');
    manager.updatePlayerName(room, 'Renamed');
    manager.markStammtisch(room, 'Friday');
    expect(manager.launchGame(room, 'kniffel')).toBeNull();
    expect(manager.returnToLobby(room)).toBeNull();
    expect(manager.removeFromParty(room, 'ben')).toBeNull();
    sent.push(...publish.mock.calls.map(([message]) => message));
    expect(sent.every((m) => m.type === 'PARTY_PRESENCE')).toBe(true);
    expect(sent.at(-1)).toMatchObject({
      stammtisch: 'Friday',
      player: { id: me, name: 'Renamed', helpers: 'all' },
      host: { id: 'anna', epoch: 7 },
    });
    // The host shows the name: said often enough.
    await anna.state({ ...now(), stammtisch: 'Friday' });
    await pass(3);
    expect(publish.mock.lastCall?.[0]).toMatchObject({ stammtisch: undefined });
    manager.leaveParty(room);
    expect(publish.mock.lastCall?.[0]).toMatchObject({ leaving: expect.any(Number) as number });
    publish.mockRestore();
  });

  it('opening an old Stammtisch, it follows the new host after 20 s', async () => {
    const me = manager.getMyPlayerId();
    const old = { ...lobby('anna', 7, ['anna', 'ben', me]), stammtisch: 'Friday' };
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${room}`, old);
    manager.joinParty(room, 'Me');
    expect(manager.canClaimHost(room)).toBe(false);
    const ben = await device('ben');
    const taken = { ...old, hostId: 'ben', hostEpoch: 8 };
    await ben.pingAsHost(taken);
    await ben.state(taken);
    expect(now().hostId).toBe('anna');
    await pass(18, () => ben.pingAsHost(taken));
    expect(now().hostId).toBe('anna');
    await pass(6, () => ben.pingAsHost(taken));
    expect(now().hostId).toBe('ben');
  });
});

describe('the host', () => {
  it('steps down for a member who replaced it while its page was asleep', async () => {
    const { hostId } = manager.createParty('Me', room);
    const ben = await device('ben');
    await ben.ping();
    const before = now();
    // Asleep: the clock goes on, no timer runs.
    vi.setSystemTime(Date.now() + 60_000);
    const taken = { ...before, hostId: 'ben', hostEpoch: (before.hostEpoch ?? 0) + 1 };
    await ben.state(taken);
    await ben.pingAsHost(taken);
    expect(now().hostId).toBe('ben');
    expect(manager.isHost(room)).toBe(false);
    expect(hostId).not.toBe('ben');
  });

  it('does not step down after a quick reload', async () => {
    const { hostId } = manager.createParty('Me', room);
    const ben = await device('ben');
    await ben.ping();
    await pass(6, () => ben.ping());
    const before = now();
    sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_HOST_ID}${room}`, hostId);
    manager.createParty('Me', room);
    await ben.state({ ...before, hostId: 'ben', hostEpoch: (before.hostEpoch ?? 0) + 1 });
    expect(now().hostId).toBe(hostId);
  });

  it('after hearing nobody for 15 s it follows a member who took over', async () => {
    manager.createParty('Me', room);
    const ben = await device('ben');
    await ben.ping();
    const before = now();
    await pass(15);
    const taken = { ...before, hostId: 'ben', hostEpoch: (before.hostEpoch ?? 0) + 1 };
    await ben.pingAsHost(taken);
    await ben.state(taken);
    expect(now().hostId).toBe('ben');
  });

  it('gets the room back from a device that alone did not hear it', async () => {
    const me = manager.getMyPlayerId();
    manager.joinParty(room, 'Me');
    const [anna, ben] = [await device('anna'), await device('ben')];
    const state = backup(lobby('anna', 7, ['anna', me, 'ben']), me);
    await anna.state(state);
    await anna.pingAsHost(state);
    await pass(30, () => ben.ping({ host: { id: 'anna', epoch: 7 } }));
    expect(now()).toMatchObject({ hostId: me, hostEpoch: 8 });
    // Anna never noticed anything and goes on hosting.
    const annaHosts = async () => {
      await anna.pingAsHost(state);
      await anna.state(state);
    };
    await pass(9, annaHosts);
    expect(now().hostId).toBe(me);
    await pass(6, annaHosts);
    expect(now()).toMatchObject({ hostId: 'anna', hostEpoch: 7 });
    expect(manager.isHost(room)).toBe(false);
  });

  it('notes when it last heard the room, for the time after a reload', async () => {
    manager.createParty('Me', room);
    const [ben, cleo] = [await device('ben'), await device('cleo')];
    await ben.ping();
    await cleo.ping();
    const last = Date.now();
    const aliveAt = () =>
      Number(sessionStorageSafe.get(`${STORAGE_PREFIXES.PARTY_ALIVE_AT}${room}`)) - last;
    await pass(12);
    expect(aliveAt()).toBeGreaterThan(9000);
    await pass(12);
    expect(aliveAt()).toBeLessThanOrEqual(12_000);
  });

  it('says in the room state whether it uses a room listener', async () => {
    const { hostId } = manager.createParty('Me', room);
    const ben = await device('ben');
    const own = () => now().players.find((p) => p.id === hostId)?.hostJoin;
    await ben.ping();
    expect(own()).toBeUndefined();
    manager.setHostJoin(JOIN);
    await ben.ping();
    expect(own()).toBe(JOIN);
    manager.setHostJoin(null);
    await ben.ping();
    expect(own()).toBeUndefined();
  });

  it('of two devices that took over at once, the later one in the order yields', async () => {
    const me = manager.getMyPlayerId();
    manager.joinParty(room, 'Me');
    const [anna, ben, cleo] = [await device('anna'), await device('ben'), await device('cleo')];
    const state = lobby('anna', 7, ['anna', 'ben', me, 'cleo']);
    await anna.state(state);
    await anna.pingAsHost(state);
    await pass(24, () => cleo.ping({ host: { id: 'anna', epoch: 7 } }));
    // Nobody is named as backup: its user decides.
    expect(now().hostId).toBe('anna');
    expect(manager.canClaimHost(room)).toBe(true);
    manager.claimHost(room);
    expect(now()).toMatchObject({ hostId: me, hostEpoch: 8, replaces: { id: 'anna', epoch: 7 } });
    const taken = {
      ...state,
      hostId: 'ben',
      hostEpoch: 8,
      replaces: { id: 'anna', epoch: 7 },
    };
    await ben.pingAsHost(taken);
    await ben.state(taken);
    expect(now()).toMatchObject({ hostId: 'ben', hostEpoch: 8 });
    expect(manager.isHost(room)).toBe(false);
  });

  it.each([
    { away: 14, hosts: 'me' },
    { away: 15, hosts: 'ben' },
  ])('reloaded after $away s without the room: $hosts', async ({ away, hosts }) => {
    const me = manager.getMyPlayerId();
    const last = lobby(me, 8, [me, 'ben']);
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${room}`, last);
    const aliveAt = Date.now() - away * 1000;
    sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_HOST_ID}${room}`, me);
    sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_ALIVE_AT}${room}`, String(aliveAt));
    manager.createParty('Me', room);
    const ben = await device('ben');
    const taken = { ...last, hostId: 'ben', hostEpoch: 9 };
    await ben.pingAsHost(taken);
    await ben.state(taken);
    expect(now().hostId).toBe(hosts === 'me' ? me : hosts);
  });

  it('re-opening a room that somebody else hosts now, it follows that host', async () => {
    const me = manager.getMyPlayerId();
    const last = lobby('ben', 8, ['ben', me]);
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${room}`, last);
    manager.createParty('Me', room);
    expect(now()).toMatchObject({ hostId: me, hostEpoch: 8 });
    const ben = await device('ben');
    await ben.state(last);
    await ben.pingAsHost(last);
    expect(now().hostId).toBe('ben');
  });
});

describe('devices', () => {
  it('a device that reloaded signs with a new key and is asked again', async () => {
    manager.createParty('Me', room);
    const ben = await device('ben');
    await ben.ping();
    const before = await ben.ping();
    ben.reload();
    await pass(18);
    // What it signed before does not count a second time.
    await ben.raw({ ...before });
    expect(manager.isPresent('ben')).toBe(false);
    await ben.ping();
    expect(manager.isPresent('ben')).toBe(true);
    expect(manager.unknownDevices(room)).toEqual([]);
  });

  it('names the player of an older app, which does not join', async () => {
    manager.createParty('Me', room);
    const [ben, old] = [await device('ben'), await device('old')];
    await ben.ping();
    const unsigned = { forge: (m: object) => ({ ...m, proof: undefined }) };
    await old.ping({ ...unsigned, player: { name: 'Olga' } });
    await ben.ping(unsigned);
    expect(manager.outdatedApps(room)).toEqual(['Olga']);
    expect(now().players.map((p) => p.id)).not.toContain('old');
    await pass(60);
    expect(manager.outdatedApps(room)).toEqual(['Olga']);
    await pass(33);
    expect(manager.outdatedApps(room)).toEqual([]);
  });
});
