/** How a guest gets another host, and what it needs for believing it (ADR-0017 §4). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_PREFIXES, storage } from '../../../lib/storage';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { begin, deviceIn, end, lobbyOf, now, pass } from '../testing/managerRoom';
import { universalPartyManager as manager } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

let room = '';
const device = (id: string) => deviceIn(room, id);
const lobby = (hostId: string, hostEpoch: number, ids: string[]) =>
  lobbyOf(room, hostId, hostEpoch, ids);

beforeEach(() => {
  room = begin(fakeBroker);
});
afterEach(() => end(room));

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

  it('lets the named backup go first when the host leaves', async () => {
    const { anna, ben, state } = await guest();
    const players = state.players.map((p) =>
      p.id === 'ben' ? { ...p, hostJoin: '192.168.1.20:47800:AbC-_0123456789' } : p,
    );
    const named = { ...state, players, standby: { id: 'ben', epoch: 7, at: 1 }, updatedAt: 2 };
    await anna.state(named);
    await anna.pingAsHost(named, { leaving: Date.now() });
    expect(manager.canClaimHost(room)).toBe(false);
    await pass(21, () => ben.ping());
    expect(manager.canClaimHost(room)).toBe(true);
  });

  it('takes over by itself as the named backup, also after it joined again', async () => {
    const { me, anna, ben, state } = await guest();
    const players = state.players.map((p) =>
      p.id === me ? { ...p, hostJoin: '192.168.1.20:47800:AbC-_0123456789' } : p,
    );
    // The same name as before is no news for the host, so its entry for this player stays older.
    manager.joinParty(room, 'Me');
    const named = { ...state, players, standby: { id: me, epoch: 7, at: 1 }, updatedAt: 2 };
    await anna.state(named);
    await anna.pingAsHost(named, { leaving: Date.now() });
    await pass(4, () => ben.ping());
    expect(now().hostId).toBe(me);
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
