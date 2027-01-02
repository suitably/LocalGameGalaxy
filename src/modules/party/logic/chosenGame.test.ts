import { describe, expect, it } from 'vitest';
import { chosenGameOf, withChosenGame } from './chosenGame';
import type { PartyRoomState } from './universalPartyManager';

const ROOM: PartyRoomState = {
  roomId: 'ROOM',
  hostId: 'host',
  hostEpoch: 5,
  status: 'lobby',
  statusAt: 100,
  activeGame: null,
  players: [],
  updatedAt: 1,
};
const WEREWOLF = { gameType: 'werewolf' } as const;
const chosen = withChosenGame(ROOM, WEREWOLF, 2)!;

describe('the chosen game of a room (#2675)', () => {
  it('is what the host chose, also after the way over the network', () => {
    expect(chosen.updatedAt).toBe(2);
    expect(chosenGameOf(JSON.parse(JSON.stringify(chosen)))).toEqual(WEREWOLF);
    const table = { gameType: 'tabletop', gameId: 'chess' } as const;
    expect(chosenGameOf(withChosenGame(chosen, table, 3))).toEqual(table);
  });

  it('is taken back, and nothing changes without a change', () => {
    expect(chosenGameOf(withChosenGame(chosen, null, 3))).toBeNull();
    expect(withChosenGame(chosen, WEREWOLF, 3)).toBeNull();
    expect(withChosenGame(ROOM, null, 3)).toBeNull();
  });

  it.each([
    ['while a game runs', { status: 'in_game' as const }],
    ['after a game has ended', { statusAt: 200 }],
    ['under the next host', { hostEpoch: 6 }],
  ])('does not count %s', (_when, change) => {
    expect(chosenGameOf({ ...chosen, ...change })).toBeNull();
  });

  it('is not chosen while a game runs', () => {
    expect(withChosenGame({ ...ROOM, status: 'in_game' }, WEREWOLF, 2)).toBeNull();
  });

  it('ignores what is no game', () => {
    const broken = { ...chosen.chosen, gameType: 7 } as unknown as PartyRoomState['chosen'];
    expect(chosenGameOf({ ...chosen, chosen: broken })).toBeNull();
    expect(chosenGameOf(null)).toBeNull();
  });
});
