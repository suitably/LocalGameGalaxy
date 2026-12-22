import { describe, expect, it } from 'vitest';
import { HostWatch } from './hostWatch';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const player = (id: string, slot: number): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: false,
  score: 0,
  joinedAt: 1,
  slot,
});
const room = (hostId: string, hostEpoch: number): PartyRoomState => ({
  roomId: 'R',
  hostId,
  hostEpoch,
  status: 'lobby',
  activeGame: null,
  players: ['anna', 'me', 'ben'].map(player),
  updatedAt: 1,
});
/** Anna hosted the room before; everybody is here unless in `away`. */
function watching() {
  const away = new Set<string>();
  const hearing = { since: 0, last: 0 };
  const watch = new HostWatch({
    myId: () => 'me',
    hearing: () => hearing,
    isPresent: (id) => !away.has(id),
  });
  watch.hostChanged(null, { wasTakenOver: true }, 0);
  return { away, hearing, watch };
}

describe('HostWatch', () => {
  it('gives the room back to a replaced host, but not after that one gave up', () => {
    for (const givesUp of [false, true]) {
      const { watch } = watching();
      const mine = room('me', 8);
      watch.hostChanged(room('anna', 7), { wasTakenOver: true, byMe: true }, 0);
      if (givesUp) watch.heardPing(mine, 'anna', { id: 'me', epoch: 8 }, 1000);
      expect(watch.judge(mine, room('anna', 7), 'anna', 2000)).toBe('hold');
      expect(watch.due(mine, 12_000)?.hostId).toBe(givesUp ? undefined : 'anna');
    }
  });

  it('takes the farewell of a host only for the time it hosts now', () => {
    const { watch } = watching();
    const now = room('anna', 7);
    watch.heardPing(now, 'anna', { id: 'anna', epoch: 7 }, 0);
    // From an earlier evening, when somebody else took over.
    watch.heardFarewell(now, 'anna', { id: 'anna', epoch: 5 });
    watch.heardFarewell(now, 'anna', { id: 'ben', epoch: 7 });
    expect(watch.judge(now, room('ben', 8), 'ben', 1000)).toBe('hold');
    watch.heardFarewell(now, 'anna', { id: 'anna', epoch: 7 });
    expect(watch.judge(now, room('ben', 8), 'ben', 1000)).toBe('apply');
  });

  it('asks only while both hosts are here', () => {
    const { watch, away } = watching();
    const now = room('anna', 7);
    watch.heardPing(now, 'anna', { id: 'anna', epoch: 7 }, 0);
    watch.judge(now, room('ben', 8), 'ben', 0);
    expect(watch.question(now, 4999)).toBeNull();
    expect(watch.question(now, 5000)).toEqual({ id: 'ben', name: 'ben' });
    for (const id of ['anna', 'ben']) {
      away.add(id);
      expect(watch.question(now, 5000)).toBeNull();
      away.delete(id);
    }
    watch.answer('ben', false);
    expect(watch.question(now, 5000)).toBeNull();
  });
});
