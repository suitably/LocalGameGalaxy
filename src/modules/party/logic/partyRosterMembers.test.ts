import { describe, expect, it } from 'vitest';
import { roomMembersOf } from './partyRoster';

describe('roomMembersOf', () => {
  const state = {
    players: [
      { id: 'a', name: 'Ann' },
      { id: 'w', name: 'Wim', spectator: true },
    ],
  } as unknown as NonNullable<Parameters<typeof roomMembersOf>[0]>;

  it('lists watchers too, and in a Stammtisch only who is here', () => {
    expect(roomMembersOf(state).map((p) => p.id)).toEqual(['a', 'w']);
    expect(roomMembersOf({ ...state, stammtisch: 'Table' }, (id) => id === 'w')).toEqual([
      { id: 'w', name: 'Wim' },
    ]);
    expect(roomMembersOf(null)).toEqual([]);
  });
});
