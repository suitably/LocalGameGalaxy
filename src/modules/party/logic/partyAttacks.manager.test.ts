/**
 * What a member of the room can no longer do with a modified app (#1258, ADR-0017). Mallory holds
 * the room key and own valid keys; every attack is one the room fell for before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retainRoomPeer } from '../../room-game';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { begin, deviceIn, end, now, pass, player } from '../testing/managerRoom';
import { universalPartyManager as manager, type PartyRoomState } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

let room = '';
const device = (id: string) => deviceIn(room, id);
const names = () => now().players.map((p) => p.name);

beforeEach(() => {
  room = begin(fakeBroker);
});
afterEach(() => end(room));

describe('on the device of the host', () => {
  async function hosting() {
    const { hostId } = manager.createParty('Hostina', room);
    const [ben, mallory] = [await device('ben'), await device('mallory')];
    await ben.ping();
    await mallory.ping();
    manager.launchGame(room, 'werewolf');
    const stop = vi.fn();
    retainRoomPeer('game', room, () => ({ stop }));
    return { hostId, ben, mallory, stop };
  }

  it('a member cannot take the room and end the game', async () => {
    const { hostId, ben, mallory, stop } = await hosting();
    const state = now();
    const claim = {
      ...state,
      hostId: 'mallory',
      hostEpoch: (state.hostEpoch ?? 0) + 1,
      status: 'lobby',
      statusAt: Date.now() + 1,
    } as PartyRoomState;
    await mallory.state(claim);
    const all = async () => {
      await ben.ping({ host: { id: hostId, epoch: state.hostEpoch ?? 0 } });
      await mallory.pingAsHost(claim);
    };
    await pass(27, all);
    expect(manager.contestedHost(room)).toBeNull();
    await pass(33, all);
    expect(now()).toMatchObject({ hostId, status: 'in_game', activeGame: 'werewolf' });
    expect(manager.isHost(room)).toBe(true);
    expect(stop).not.toHaveBeenCalled();
    // The host is told about it, and staying hides the line.
    expect(manager.contestedHost(room)).toMatchObject({ id: 'mallory', name: 'mallory' });
    manager.decideHost(room, 'mallory', false);
    await mallory.state(claim);
    await pass(33, () => mallory.pingAsHost(claim));
    expect(manager.contestedHost(room)).toBeNull();
    expect(now().hostId).toBe(hostId);
  });

  it('invented players cannot use up the choice', async () => {
    const { hostId, mallory } = await hosting();
    const state = now();
    for (const id of ['x1', 'x2', 'x3', 'x4']) {
      const claim = { ...state, hostId: id, hostEpoch: (state.hostEpoch ?? 0) + 1 };
      const eve = await device(id);
      await eve.pingAsHost(claim);
      await eve.state(claim);
      await pass(33, () => eve.pingAsHost(claim));
      expect(manager.contestedHost(room)?.id).toBe(id);
      manager.decideHost(room, id, false);
    }
    expect(now().hostId).toBe(hostId);
    const claim = { ...state, hostId: 'mallory', hostEpoch: (state.hostEpoch ?? 0) + 1 };
    await mallory.state(claim);
    await pass(33, () => mallory.pingAsHost(claim));
    manager.decideHost(room, 'mallory', true);
    expect(now().hostId).toBe('mallory');
  });

  it('a claim that is no proper room state is not kept', async () => {
    const { hostId, ben } = await hosting();
    // Not in the player list, so its name would be looked up in its own state.
    const eve = await device('eve');
    const epoch = (now().hostEpoch ?? 0) + 1;
    const gone = { host: { id: 'eve', epoch }, player: { updatedAt: 1, joinedAt: 1 } };
    await eve.ping({ ...gone, leaving: Date.now() + 1 });
    for (const players of [[null], [{ id: 'eve', name: {} }], [{ name: 'eve' }]]) {
      const claim = { ...now(), hostId: 'eve', hostEpoch: epoch, players };
      await eve.state(claim as unknown as PartyRoomState);
      await pass(33, async () => {
        await eve.ping(gone);
        await ben.ping();
      });
      expect(manager.contestedHost(room)).toBeNull();
    }
    expect(now().hostId).toBe(hostId);
  });

  it('a member cannot end or change the game, remove or rename a player', async () => {
    const { hostId, ben, mallory, stop } = await hosting();
    const forged = {
      ...now(),
      status: 'lobby' as const,
      activeGame: null,
      statusAt: Date.now() + 5,
      stammtisch: 'Mallorys',
      left: { ben: Date.now() + 5 },
      players: now().players.map((p) => ({ ...p, name: 'x', score: 9, updatedAt: Date.now() + 5 })),
    };
    await mallory.state(forged);
    await mallory.state(forged, { as: hostId });
    await mallory.raw(forged);
    await ben.ping();
    expect(now()).toMatchObject({ status: 'in_game', activeGame: 'werewolf' });
    expect(now().stammtisch).toBeUndefined();
    expect(names()).toEqual(['Hostina', 'ben', 'mallory']);
    expect(stop).not.toHaveBeenCalled();
  });

  it('nobody can speak for an absent player', async () => {
    const { ben, mallory } = await hosting();
    await pass(18);
    expect(manager.isPresent('ben')).toBe(false);
    const asBen = { as: 'ben', player: { name: 'Not Ben', updatedAt: Date.now() + 5 } };
    // With the own keys, with Ben's public ones, without any, and with Ben's signature on it.
    await mallory.ping(asBen);
    await mallory.ping({ ...asBen, keys: await ben.identity() });
    await mallory.ping({ ...asBen, keys: { seal: ben.seal } });
    await mallory.ping({ player: { id: 'ben', name: 'Not Ben', updatedAt: Date.now() + 5 } });
    await mallory.ping({ ...asBen, forge: (m) => ({ ...m, proof: undefined }) });
    await ben.ping({ forge: (m) => ({ ...m, player: { id: 'ben', name: 'Not Ben' } }) });
    expect(manager.isPresent('ben')).toBe(false);
    expect(names()).not.toContain('Not Ben');
    await mallory.ping({ ...asBen, leaving: Date.now() });
    expect(names()).toContain('ben');
    await ben.ping();
    expect(manager.isPresent('ben')).toBe(true);
  });

  it('a recorded ping does not count a second time', async () => {
    const { ben, mallory } = await hosting();
    const recorded = await ben.ping();
    await pass(18);
    // Encrypted anew, so the broker client does not drop it as a duplicate.
    await mallory.raw({ ...recorded });
    expect(manager.isPresent('ben')).toBe(false);
  });

  it('a new player chooses neither seat nor score', async () => {
    const { ben } = await hosting();
    const eve = await device('eve');
    await eve.ping({ player: { slot: 9, score: 500, isHost: true } });
    await ben.ping();
    expect(now().players.find((p) => p.id === 'eve')).toMatchObject({
      slot: 3,
      score: 0,
      isHost: false,
    });
  });
});

describe('on the device of a guest', () => {
  /** Anna hosts; this device, Ben and Mallory are her guests. */
  async function guest() {
    const me = manager.getMyPlayerId();
    manager.joinParty(room, 'Me');
    const [anna, ben, mallory] = [
      await device('anna'),
      await device('ben'),
      await device('mallory'),
    ];
    const state: PartyRoomState = {
      roomId: room,
      hostId: 'anna',
      hostEpoch: 7,
      status: 'in_game',
      statusAt: 5,
      activeGame: 'werewolf',
      players: [player('anna', 0), player('ben', 1), player(me, 2), player('mallory', 3)],
      updatedAt: 1,
    };
    await anna.state(state);
    await anna.pingAsHost(state);
    await mallory.ping();
    await ben.ping();
    const claim: PartyRoomState = { ...state, hostId: 'mallory', hostEpoch: 8 };
    const claimAll = async () => {
      await mallory.state(claim);
      await mallory.pingAsHost(claim);
    };
    return { me, anna, ben, mallory, state, claim, claimAll };
  }

  it('follows its host, not a member who claims the room', async () => {
    const { anna, state, claimAll } = await guest();
    const both = async () => {
      await anna.pingAsHost(state);
      await claimAll();
    };
    // Settled with Anna before Mallory says anything.
    await pass(9, () => anna.pingAsHost(state));
    await pass(27, both);
    expect(manager.contestedHost(room)).toBeNull();
    await pass(9, both);
    expect(now().hostId).toBe('anna');
    expect(manager.contestedHost(room)).toMatchObject({ id: 'mallory', name: 'mallory' });
    manager.decideHost(room, 'mallory', true);
    expect(now().hostId).toBe('mallory');
  });

  it('does not believe that somebody signs with the device of a player it never met', async () => {
    const { mallory, state } = await guest();
    const cleo = await device('cleo');
    // Cleo's public key is known to everybody; the signing key is Mallory's.
    await mallory.ping({ as: 'cleo', keys: { seal: cleo.seal } });
    await mallory.state({ ...state, hostId: 'cleo' }, { as: 'cleo', keys: { seal: cleo.seal } });
    expect(manager.isPresent('cleo')).toBe(false);
    expect(now().hostId).toBe('anna');
    await cleo.ping();
    expect(manager.isPresent('cleo')).toBe(true);
  });

  it('is shown no game but that of its host', async () => {
    const { ben, mallory, state } = await guest();
    const fake = { ...state, activeGame: 'kniffel' as const, statusAt: 99, gameId: 'fake' };
    await mallory.state(fake);
    await mallory.state(fake, { as: 'anna' });
    await mallory.raw(fake);
    await ben.ping();
    expect(now()).toMatchObject({ activeGame: 'werewolf', statusAt: 5 });
  });

  it('ignores a recorded state of its host', async () => {
    const { anna, mallory, state } = await guest();
    const standby = { id: 'mallory', epoch: 7, at: 6 };
    const old = await anna.state({ ...state, standby });
    await anna.state({ ...state, standby: { ...standby, id: 'ben', at: 7 } });
    await mallory.raw({ ...old });
    expect(now().standby?.id).toBe('ben');
  });

  it('nobody can keep a lost host alive or hand its room over', async () => {
    const { me, ben, mallory, state } = await guest();
    await mallory.state({ ...state, hostId: 'ben', hostEpoch: 8 }, { as: 'anna' });
    await ben.ping();
    expect(now().hostId).toBe('anna');
    // Anna is gone. Ben, who would be next, is as well.
    await pass(45, async () => {
      await mallory.pingAsHost(state, { as: 'anna', host: { id: 'anna', epoch: 7 }, keys: {} });
      await mallory.ping();
    });
    // The user has to answer whether that device is Anna; "no" lets the takeover go on.
    const [asked] = manager.unknownDevices(room);
    expect(asked).toMatchObject({ id: 'anna' });
    expect(manager.canClaimHost(room)).toBe(false);
    manager.decideDevice(room, asked, false);
    await pass(24, async () => {
      await mallory.pingAsHost(state, { as: 'anna', host: { id: 'anna', epoch: 7 } });
      await mallory.ping();
    });
    expect(manager.canClaimHost(room)).toBe(true);
    manager.claimHost(room);
    expect(now()).toMatchObject({ hostId: me, hostEpoch: 8 });
  });
});
