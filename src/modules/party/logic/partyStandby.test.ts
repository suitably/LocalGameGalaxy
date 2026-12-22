import { afterEach, describe, expect, it } from 'vitest';
import { chosenStandbyId } from './hostJoin';
import { handOverHost } from './hostHandover';
import { mergeIncomingState, removePlayer } from './partyRoster';
import { rankHosts, takeOverHost } from './partySession';
import { partyDeviceKeys } from './partyDeviceKeys';
import { partyStandby } from './partyStandby';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const WD = '192.168.1.20:47800:AbC-_0123456789';
const key = (c: string) => `${c.repeat(43)}.${c.repeat(43)}`;
const player = (id: string, extra: Partial<PartyPlayer> = {}): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: id === 'a',
  score: 0,
  joinedAt: 1,
  ...extra,
});
const room = (extra: Partial<PartyRoomState> = {}): PartyRoomState => ({
  roomId: 'R',
  hostId: 'a',
  hostEpoch: 1,
  status: 'in_game',
  activeGame: 'werewolf',
  players: [
    player('a', { slot: 0 }),
    player('c', { slot: 1, hostJoin: WD }),
    player('b', { slot: 2, hostJoin: WD }),
  ],
  updatedAt: 1,
  ...extra,
});
/** This device is `me` and knows the keys of the others. */
const learn = () => ['a', 'b', 'c'].forEach((id) => partyDeviceKeys.learn('R', id, key(id)));

afterEach(() => partyStandby.forget('R'));

describe('the standby host', () => {
  it('nobody gets a mirror until the host chooses one device', () => {
    learn();
    const state = room();
    expect(partyStandby.roleFor(state, 'a')).toMatchObject({ standbyId: null, mirrorTo: null });
    const chosen = { ...state, standby: partyStandby.choose(state, 'b', 5) };
    expect(partyStandby.roleFor(chosen, 'a')).toMatchObject({
      standbyId: 'b',
      mirrorTo: { id: 'b', key: key('b') },
    });
    // It is also first in line, before a standby device with a lower seat.
    expect(rankHosts(state, state.players.slice(1))[0].id).toBe('c');
    expect(rankHosts(chosen, chosen.players.slice(1))[0].id).toBe('b');
  });

  it('a message from the room cannot choose for the host', () => {
    learn();
    const state = room();
    partyStandby.roleFor(state, 'a');
    const forged = { ...state, standby: { id: 'c', epoch: 1, at: 99 } };
    expect(partyStandby.roleFor(forged, 'a').mirrorTo).toBeNull();
    const chosen = { ...forged, standby: partyStandby.choose(forged, 'b', 5) };
    expect(chosen.standby.at).toBe(100);
    expect(partyStandby.roleFor(chosen, 'a').mirrorTo?.id).toBe('b');
  });

  it('mirrors to nobody whose id two keys claim, until the host decided', () => {
    learn();
    expect(partyDeviceKeys.learn('R', 'd', 'not a key')).toBe(false);
    const state = room();
    const chosen = { ...state, standby: partyStandby.choose(state, 'b', 5) };
    expect(partyStandby.roleFor(chosen, 'a').mirrorTo?.key).toBe(key('b'));
    expect([partyStandby.status('R', 'b'), partyStandby.status('R', 'd')]).toEqual([
      'ready',
      'noKey',
    ]);
    expect(partyDeviceKeys.learn('R', 'b', key('b'))).toBe(false);
    expect(partyDeviceKeys.learn('R', 'b', key('x'))).toBe(true);
    expect(partyDeviceKeys.learn('R', 'b', key('x'))).toBe(false);
    expect(partyStandby.status('R', 'b')).toBe('disputed');
    expect(partyStandby.roleFor(chosen, 'a')).toMatchObject({ standbyId: 'b', mirrorTo: null });
    // Turned down: the known device is the backup again. Allowed: the new one is.
    partyDeviceKeys.refuse('R', 'b', key('x'));
    expect(partyStandby.roleFor(chosen, 'a').mirrorTo?.key).toBe(key('b'));
    partyDeviceKeys.trust('R', 'b', key('x'));
    expect(partyStandby.roleFor(chosen, 'a').mirrorTo?.key).toBe(key('x'));
  });

  it('the choice ends with its host, without the host app and when the player is gone', () => {
    const state = room({ standby: { id: 'b', epoch: 1, at: 5 } });
    expect(chosenStandbyId(state)).toBe('b');
    expect(chosenStandbyId(takeOverHost(state, 'c', 9))).toBeNull();
    expect(chosenStandbyId(removePlayer(state, 'b', 9))).toBeNull();
    expect(chosenStandbyId(room({ ...state, players: [player('a'), player('b')] }))).toBeNull();
  });

  it('a late copy with an older choice does not win a merge', () => {
    const now = room({ standby: { id: null, epoch: 1, at: 6 } });
    const late = room({ standby: { id: 'b', epoch: 1, at: 5 } });
    const merge = (current: PartyRoomState, incoming: PartyRoomState) =>
      mergeIncomingState(current, incoming, { myId: 'c', isRoomCreator: false, now: 9 }).standby;
    expect(merge(now, late)?.id).toBeNull();
    expect(merge(late, now)?.id).toBeNull();
    expect(merge(late, room())?.id).toBe('b');
  });

  it('a handover sends the game to the new host only, which takes it from the old one', () => {
    learn();
    const state = room();
    partyStandby.roleFor(state, 'a');
    partyStandby.handTo('R', 'c');
    const next = handOverHost(state, 'a', 'c', 9)!;
    expect(partyStandby.roleFor(next, 'a').mirrorTo?.id).toBe('c');
    expect(partyStandby.roleFor({ ...next, hostId: 'b' }, 'a').mirrorTo).toBeNull();
    partyStandby.forget('R');
    learn();
    partyStandby.roleFor(state, 'c');
    expect(partyStandby.roleFor(next, 'c')).toMatchObject({
      mirrorTo: null,
      mirrorFrom: { id: 'a', key: key('a') },
    });
  });

  it('a takeover by a device that was not chosen gets nothing from the old host', () => {
    learn();
    const state = room();
    partyStandby.roleFor(state, 'a');
    const chosen = { ...state, standby: partyStandby.choose(state, 'b', 5) };
    partyStandby.roleFor(chosen, 'a');
    expect(partyStandby.roleFor(takeOverHost(chosen, 'c', 9), 'a').mirrorTo).toBeNull();
  });

  it('the host keeps its own choice, above any choice the room claims', () => {
    const merge = (current: PartyRoomState, incoming: PartyRoomState, myId: string) =>
      mergeIncomingState(current, incoming, { myId, isRoomCreator: myId === 'a', now: 9 }).standby;
    const mine = room({ standby: { id: 'b', epoch: 1, at: 5 } });
    const forged = room({ standby: { id: 'c', epoch: 1, at: 99 } });
    const answer = merge(mine, forged, 'a');
    expect(answer).toEqual({ id: 'b', epoch: 1, at: 100 });
    // A guest that believed the forged one follows the host again.
    expect(merge(forged, room({ standby: answer }), 'c')?.id).toBe('b');
    // Also when the host chose nobody.
    expect(merge(room(), forged, 'a')).toEqual({ id: null, epoch: 1, at: 100 });
  });

  it('knows a running game this device got with the room, until it runs it', () => {
    const state = room({ statusAt: 7 });
    partyStandby.roleFor(state, 'c');
    expect(partyStandby.inheritsGame(state)).toBe(false);
    const mine = handOverHost(state, 'a', 'c', 9)!;
    partyStandby.roleFor(mine, 'c');
    expect(partyStandby.inheritsGame(mine)).toBe(true);
    // A game launched later is this host's own.
    expect(partyStandby.inheritsGame({ ...mine, statusAt: 8 })).toBe(false);
    partyStandby.gameArrived('R');
    expect(partyStandby.inheritsGame(mine)).toBe(false);
  });
});
