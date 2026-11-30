import { describe, expect, it, vi } from 'vitest';

vi.mock('../db', () => ({
  default: {
    scores: {
      toArray: async () => [
        { songId: 's1', profileId: 'p1', score: 4200, date: '2026-01-02T03:04:05.000Z' },
        { songId: 's2', profileId: 'p1', score: 100, date: '2026-01-03T00:00:00.000Z' },
        { songId: 's1', profileId: 'p2', score: 5200, date: '2026-01-02T03:04:05.000Z' },
      ],
    },
  },
}));

import type { SongMeta } from '../db';
import type { UserProfile } from '../types';
import { loadHistorySessions } from './useHistory';

describe('loadHistorySessions', () => {
  it('groups scores by date and song, newest session and best player first', async () => {
    const songs = [{ id: 's1', title: 'One' }] as SongMeta[];
    const profiles = [{ id: 'p2', name: 'Bea' }] as UserProfile[];

    const sessions = await loadHistorySessions(songs, profiles);

    expect(sessions.map((s) => s.id)).toEqual([
      '2026-01-03T00:00:00.000Z-s2',
      '2026-01-02T03:04:05.000Z-s1',
    ]);
    expect(sessions[0].song).toBeUndefined();
    expect(sessions[1].song?.title).toBe('One');
    expect(sessions[1].players.map((p) => [p.profileId, p.score, p.profile?.name])).toEqual([
      ['p2', 5200, 'Bea'],
      ['p1', 4200, undefined],
    ]);
  });
});
