/** Whom a device believes that has just come, reloaded or has an older app (ADR-0017). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { retainRoomPeer, setRoomStar, type RoomStar } from '../../room-game';
import { encryptPayload } from '../../sync';
import { getRoomKey } from '../../sync/roomKeys';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { begin, deviceIn, end, lobbyOf, now, pass, player } from '../testing/managerRoom';
import { PartyWire } from './partyWire';
import { universalPartyManager as manager, type PartyRoomState } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

let room = '';
const device = (id: string) => deviceIn(room, id);

beforeEach(() => {
  room = begin(fakeBroker);
});
afterEach(() => end(room));

describe('on a device that has just come', () => {
  const running = (hostId: string, hostEpoch: number): PartyRoomState => ({
    roomId: room,
    hostId,
    hostEpoch,
    status: 'lobby',
    statusAt: 5,
    activeGame: null,
    players: [player('anna', 0), player('mallory', 1)],
    updatedAt: 1,
  });

  it('a recording of a host that is gone does not make it the host', async () => {
    manager.joinParty(room, 'Me');
    const anna = await device('anna');
    anna.isGone = true;
    await anna.state(running('anna', 7));
    await anna.pingAsHost({ hostEpoch: 7 });
    expect(now().hostId).toBe('');
    expect(manager.isPresent('anna')).toBe(false);
  });

  it('a recording from before it came does not count, only the last state', async () => {
    manager.joinParty(room, 'Me');
    const anna = await device('anna');
    const old = await anna.state({ ...running('anna', 7), statusAt: 4 }, { isEarlier: true });
    const last = await anna.state(running('anna', 7), { isEarlier: true });
    // Anna answers the question that the recording raises, but says how far she is.
    await anna.raw({ ...old });
    expect(now().hostId).toBe('');
    await anna.raw({ ...old });
    expect(now().hostId).toBe('');
    await anna.raw(last);
    expect(now()).toMatchObject({ hostId: 'anna', statusAt: 5 });
  });

  it('the user chooses when a second host is heard, whatever the epochs say', async () => {
    manager.joinParty(room, 'Me');
    const [anna, mallory] = [await device('anna'), await device('mallory')];
    const roles = vi.fn();
    const keys = vi.fn();
    const fake = running('mallory', 900);
    await mallory.state(fake);
    expect(now().hostId).toBe('mallory');
    retainRoomPeer('game', room, () => ({
      stop: () => {},
      setRoomRole: roles,
      setKnownKeys: keys,
    }));
    await pass(9, async () => {
      await mallory.pingAsHost(fake);
      await anna.pingAsHost({ hostEpoch: 7 });
      await anna.state(running('anna', 7));
    });
    expect(now().hostId).toBe('mallory');
    // Nothing is preselected, the codes tell them apart, and the games follow nobody yet.
    expect(manager.hostChoice(room)).toEqual([
      { id: 'mallory', name: 'mallory', key: mallory.seal },
      { id: 'anna', name: 'anna', key: anna.seal },
    ]);
    expect(manager.contestedHost(room)).toBeNull();
    expect(roles).toHaveBeenLastCalledWith(expect.objectContaining({ hostId: '' }));
    expect(keys).toHaveBeenLastCalledWith({});
    manager.decideHost(room, 'anna', true);
    expect(now()).toMatchObject({ hostId: 'anna', hostEpoch: 7 });
    expect(manager.hostChoice(room)).toEqual([]);
    expect(roles).toHaveBeenLastCalledWith(expect.objectContaining({ hostId: 'anna' }));
    expect(keys).toHaveBeenLastCalledWith(expect.objectContaining({ anna: anna.seal }));
  });
});

describe('a room stored in an earlier session', () => {
  const store = (state: PartyRoomState) =>
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${room}`, state);
  const ids = () => now().players.map((p) => p.id);

  it('does not keep a returning guest from the host of today (#1783)', async () => {
    store({ ...lobbyOf(room, 'old', 7, ['old', 'me-then']), status: 'in_game' });
    manager.joinParty(room, 'Me');
    expect(now()).toMatchObject({ hostId: '', status: 'lobby' });
    expect(ids()).toEqual([manager.getMyPlayerId()]);
    const anna = await device('anna');
    const lobby = lobbyOf(room, 'anna', 9, ['anna']);
    await anna.state(lobby);
    await anna.pingAsHost(lobby);
    expect(now().hostId).toBe('anna');
  });

  it('does not seat its players again when the host opens the room anew (#1782)', () => {
    store({ ...lobbyOf(room, 'me-then', 7, ['me-then', 'ben']), status: 'in_game' });
    const { state, hostId } = manager.createParty('Me', room);
    expect(state).toMatchObject({ hostId, status: 'lobby' });
    expect(state.players).toMatchObject([{ id: hostId, name: 'Me' }]);
    expect(state.hostEpoch).toBeGreaterThan(7);
  });

  it('keeps the members of a Stammtisch, whoever hosted it', () => {
    store({ ...lobbyOf(room, 'ben', 7, ['ben', 'cleo']), stammtisch: 'Friday' });
    const { hostId } = manager.createParty('Me', room);
    expect(now().stammtisch).toBe('Friday');
    expect(ids().sort()).toEqual([hostId, 'ben', 'cleo'].sort());
  });

  it('is the room of today for a tab that reloads', () => {
    const me = manager.getMyPlayerId();
    store(lobbyOf(room, 'anna', 7, ['anna', me]));
    manager.joinParty(room, 'Me');
    expect(now().hostId).toBe('anna');
    expect(ids()).toEqual(['anna', me]);
  });

  it('gives way when its host is still here, e.g. in another tab', async () => {
    const running = lobbyOf(room, 'anna', 7, ['anna', 'ben']);
    store(running);
    manager.createParty('Me', room);
    const anna = await device('anna');
    await pass(6, async () => {
      await anna.pingAsHost(running);
      await anna.state(running);
    });
    expect(now().hostId).toBe('anna');
    expect(manager.isHost(room)).toBe(false);
  });
});

describe('a handover to a device that has just come', () => {
  it('tells its game from whom the table comes', async () => {
    manager.joinParty(room, 'Me');
    const me = manager.getMyPlayerId();
    const anna = await device('anna');
    const running: PartyRoomState = {
      ...lobbyOf(room, 'anna', 7, ['anna', me]),
      status: 'in_game',
      activeGame: 'tabletop',
    };
    await anna.state(running);
    const roles = vi.fn();
    retainRoomPeer('game', room, () => ({ stop: () => {}, setRoomRole: roles }));
    // Within the first seconds, in which its games follow nobody yet.
    expect(roles).toHaveBeenLastCalledWith(expect.objectContaining({ hostId: '' }));
    await anna.state({ ...running, hostId: me, hostEpoch: 8, updatedAt: 2 });
    expect(now().hostId).toBe(me);
    expect(roles).toHaveBeenLastCalledWith(
      expect.objectContaining({ hostId: me, mirrorFrom: { id: 'anna', key: anna.seal } }),
    );
    expect(manager.inheritsGame(room)).toBe(true);
  });
});

describe('a guest whose direct link to the host opens', () => {
  it('says at once who it is: the host has heard nothing before', async () => {
    manager.joinParty(room, 'Me');
    await vi.advanceTimersByTimeAsync(100);
    const sent: string[] = [];
    let isOpen = false;
    let opened = () => {};
    const link = {
      send: (data: unknown) => {
        if (isOpen) sent.push(JSON.stringify(data));
        return isOpen;
      },
      onMessage: () => () => {},
    } as unknown as Extract<RoomStar, { role: 'guest' }>['link'];
    setRoomStar(room, {
      role: 'guest',
      link,
      selfId: manager.getMyPlayerId(),
      isOpen: () => isOpen,
      onOpenChange: (listener) => {
        opened = listener;
        return () => {};
      },
    });
    isOpen = true;
    opened();
    // Within a second, long before the next regular ping.
    await vi.waitFor(() => {
      expect(sent.join()).toContain('PARTY_PRESENCE');
      expect(sent.join()).toContain('ROOM_KEYS');
    });
    setRoomStar(room, null);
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

  it('names the player of an app whose messages have no number, and takes nothing else of it', async () => {
    manager.createParty('Me', room);
    const ben = await device('ben');
    await ben.ping();
    const channelId = `party_${room}`;
    /** On the wire as version 1.5.0 sends it (or with a proof, as nobody does without a number). */
    const deliver = async (payload: object, timestamp: number) => {
      const envelope = { version: 1, channelId, senderClientId: 'old', timestamp, payload };
      const wire = await encryptPayload(JSON.stringify(envelope), getRoomKey(room)!);
      fakeBroker.deliver(`lgg/party/${channelId}`, wire);
    };
    const pingOf = (id: string, name: string) => ({
      type: 'PARTY_PRESENCE',
      roomId: room,
      player: { ...player(id, 1), name },
    });
    const receive = vi.spyOn(PartyWire.prototype, 'receive');
    receive.mockClear();
    await deliver({ ...pingOf('signed', 'Sam'), proof: {} }, 1);
    await deliver({ type: 'ROOM_KEYS', roomId: room }, 2);
    await deliver(pingOf('old', 'Olga'), 3);
    await vi.waitFor(() => expect(manager.outdatedApps(room)).toEqual(['Olga']));
    expect(receive.mock.calls).toEqual([[pingOf('old', 'Olga')]]);
    expect(now().players.map((p) => p.id)).not.toContain('old');
    expect(manager.isPresent('old')).toBe(false);
  });
});
