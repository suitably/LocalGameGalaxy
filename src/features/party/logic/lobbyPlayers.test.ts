import { describe, expect, it } from 'vitest';
import type { PartyPlayer } from '../../../modules/party';
import { isAloneInRoom, otherPlayerNames, seatedCount } from './lobbyPlayers';

const player = (id: string, extra: Partial<PartyPlayer> = {}): PartyPlayer =>
  ({ id, name: id, isHost: false, ...extra }) as PartyPlayer;
const here = () => false;

describe('seatedCount', () => {
  it('counts neither those who watch nor those who are away', () => {
    const players = [player('a'), player('b', { spectator: true }), player('c'), player('d')];
    expect(seatedCount(players, here)).toBe(3);
    expect(seatedCount(players, (id) => id === 'c')).toBe(2);
  });
});

describe('isAloneInRoom', () => {
  it('goes by the roster in an ordinary room', () => {
    const room = { isStammtisch: false, othersHere: false };
    expect(isAloneInRoom([], room)).toBe(true);
    expect(isAloneInRoom([player('a')], room)).toBe(true);
    expect(isAloneInRoom([player('a'), player('b')], room)).toBe(false);
  });

  it('goes by who is here in a Stammtisch, whose roster lists absent members', () => {
    const members = [player('a'), player('b')];
    expect(isAloneInRoom(members, { isStammtisch: true, othersHere: false })).toBe(true);
    expect(isAloneInRoom(members, { isStammtisch: true, othersHere: true })).toBe(false);
  });
});

describe('otherPlayerNames', () => {
  it('leaves out this device, those who watch and those who are away', () => {
    const players = [player('me'), player('a'), player('w', { spectator: true }), player('b')];
    expect(otherPlayerNames(players, 'me', here)).toEqual(['a', 'b']);
    expect(otherPlayerNames(players, 'me', (id) => id === 'b')).toEqual(['a']);
  });
});
