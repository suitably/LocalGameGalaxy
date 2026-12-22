import { describe, expect, it } from 'vitest';
import { isDefaultPlayerName } from '../../lib/defaultPlayerName';
import { mergeIntoRoster, parseRoster, rosterForGame } from './localRoster';

const roster = (...names: string[]) => names.map((name) => ({ name }));
const local = (...names: string[]) => names.map((name) => ({ name, isRemote: false }));
const view = {
  minPlayers: 3,
  maxPlayers: 4,
  defaults: local('Player 1', 'Player 2', 'Player 3'),
  scope: 'imposter',
};

describe('rosterForGame', () => {
  it('shows the first maxPlayers players', () => {
    expect(rosterForGame(roster('A', 'B', 'C', 'D', 'E'), view)).toEqual(local('A', 'B', 'C', 'D'));
    expect(
      rosterForGame(roster('A', 'B', 'C', 'D', 'E'), { ...view, maxPlayers: undefined }),
    ).toHaveLength(5);
  });

  it('fills up to minPlayers with default names that are not taken', () => {
    expect(rosterForGame(roster('player 1 ', 'Ada'), view).map((p) => p.name)).toEqual([
      'player 1 ',
      'Ada',
      'Player 2',
    ]);
  });

  it('shows all defaults of the game for an empty roster, up to its maximum', () => {
    expect(rosterForGame([], { ...view, minPlayers: 2 })).toEqual(view.defaults);
    expect(rosterForGame([], { ...view, minPlayers: 2, maxPlayers: 2 })).toHaveLength(2);
  });
});

describe('mergeIntoRoster', () => {
  it('keeps the players the game could not show at the end', () => {
    expect(mergeIntoRoster(roster('A', 'B', 'C', 'D'), local('B', 'X'), 2, 'imposter')).toEqual(
      roster('B', 'X', 'C', 'D'),
    );
  });

  it('keeps names unique, also against hidden players', () => {
    expect(
      mergeIntoRoster(roster('A', 'Bob'), local('A', ' bob ', 'a', ''), 1, 'imposter'),
    ).toEqual(roster('A', 'bob'));
  });

  it('handles an empty roster and an emptied game list', () => {
    expect(mergeIntoRoster([], local('A'), 0, 'imposter')).toEqual(roster('A'));
    expect(mergeIntoRoster(roster('A'), [], 1, 'imposter')).toEqual([]);
  });

  it('keeps remote flags per game', () => {
    const remote = mergeIntoRoster(roster('A'), [{ name: 'A', isRemote: true }], 1, 'guessart');
    expect(remote).toEqual([{ name: 'A', remoteIn: ['guessart'] }]);
    expect(rosterForGame(remote, view)[0]).toEqual({ name: 'A', isRemote: false });
    // Another game's edit does not clear it, the game itself does.
    expect(mergeIntoRoster(remote, local('A'), 1, 'imposter')).toEqual(remote);
    expect(mergeIntoRoster(remote, local('A'), 1, 'guessart')).toEqual(roster('A'));
  });
});

describe('parseRoster', () => {
  it('drops damaged entries and duplicates', () => {
    expect(
      parseRoster([
        null,
        'x',
        { name: 3 },
        { name: ' A ' },
        { name: 'a' },
        { name: 'B', remoteIn: [1, 'g'] },
      ]),
    ).toEqual([{ name: 'A' }, { name: 'B', remoteIn: ['g'] }]);
  });
});

describe('isDefaultPlayerName', () => {
  it('knows the default names of both languages', () => {
    expect(['Player 1', 'Spieler 12'].every(isDefaultPlayerName)).toBe(true);
    expect(['Ada', 'Player', 'Player One'].some(isDefaultPlayerName)).toBe(false);
  });
});
