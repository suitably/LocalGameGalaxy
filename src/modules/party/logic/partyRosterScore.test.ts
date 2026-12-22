import { describe, it, expect } from 'vitest';
import { mergeRoster } from './partyRoster';
import type { PartyPlayer } from './universalPartyManager';

const player = (id: string, fields: Partial<PartyPlayer> = {}): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: false,
  score: 0,
  joinedAt: 1,
  ...fields,
});

describe('party scores (#1175)', () => {
  it('mergeRoster keeps local-only players and takes the score of the newer copy (#1175)', () => {
    const merged = mergeRoster(
      [player('a', { score: 5 }), player('local')],
      [player('a', { score: 3, name: 'A renamed' }), player('new', { score: 2 })],
    );
    expect(merged.map((p) => [p.id, p.name, p.score])).toEqual([
      ['a', 'A renamed', 3],
      ['local', 'local', 0],
      ['new', 'new', 2],
    ]);
  });

  it('mergeRoster spreads a score reset and ignores an older copy with a higher score (#1175)', () => {
    const reset = player('a', { score: 0, updatedAt: 9 });
    const old = player('a', { score: 7, updatedAt: 4 });
    expect(mergeRoster([old], [reset])[0].score).toBe(0);
    expect(mergeRoster([reset], [old])[0].score).toBe(0);
  });
});
