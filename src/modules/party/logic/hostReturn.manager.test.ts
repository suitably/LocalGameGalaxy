/** What a host does when it was away, or when another device hosts, too (ADR-0017 §4). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_PREFIXES, sessionStorageSafe, storage } from '../../../lib/storage';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { begin, deviceIn, end, lobbyOf, now, pass } from '../testing/managerRoom';
import { universalPartyManager as manager, type PartyRoomState } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

let room = '';
const device = (id: string) => deviceIn(room, id);
const lobby = (hostId: string, hostEpoch: number, ids: string[]) =>
  lobbyOf(room, hostId, hostEpoch, ids);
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
  room = begin(fakeBroker);
});
afterEach(() => end(room));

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
