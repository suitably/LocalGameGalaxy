import { describe, expect, it } from 'vitest';
import type { SongMeta } from '../db';
import {
  appendEntry,
  entriesMissingParticipant,
  moveEntry,
  moveEntryById,
  prependEntry,
  removeEntry,
  reorderEntryParticipant,
  replaceEntrySong,
  toggleEntryParticipant,
  type QueueEntryLike,
} from './queueOps';

const song = (id: string) => ({ id, title: id, artist: 'a' }) as unknown as SongMeta;
const entry = (id: string): QueueEntryLike => ({ id, song: song(`s-${id}`) });
const ids = (q: readonly QueueEntryLike[]) => q.map((e) => e.id);

describe('queueOps', () => {
  const base = [entry('a'), entry('b'), entry('c')];

  it('moveEntryById puts the entry at toIndex of the result and ignores bad input', () => {
    expect(ids(moveEntryById(base, 'a', 2))).toEqual(['b', 'c', 'a']);
    expect(ids(moveEntryById(base, 'c', 0))).toEqual(['c', 'a', 'b']);
    expect(moveEntryById(base, 'zzz', 1)).toBe(base);
    expect(moveEntryById(base, 'a', 3)).toBe(base);
    expect(moveEntryById(base, 'a', -1)).toBe(base);
    expect(moveEntryById(base, 'b', 1)).toBe(base);
  });

  it('appends and prepends without mutating', () => {
    expect(ids(appendEntry(base, entry('d')))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(prependEntry(base, entry('d')))).toEqual(['d', 'a', 'b', 'c']);
    expect(base).toHaveLength(3);
  });

  it('removes by id', () => {
    expect(ids(removeEntry(base, 'b'))).toEqual(['a', 'c']);
  });

  it('replaces only the song of the matching item', () => {
    const next = replaceEntrySong(base, 'b', song('new'));
    expect(next[1].song.id).toBe('new');
    expect(next[0]).toBe(base[0]);
  });

  it('moves entries and ignores out-of-range indexes', () => {
    expect(ids(moveEntry(base, 0, 2))).toEqual(['b', 'c', 'a']);
    expect(moveEntry(base, -1, 1)).toBe(base);
    expect(moveEntry(base, 0, 3)).toBe(base);
  });

  it('toggles and reorders participants of one item only', () => {
    const profile = { name: 'Ann', avatar: 'x' } as unknown as Parameters<
      typeof toggleEntryParticipant
    >[3];
    const added = toggleEntryParticipant(base, 'a', 'dev1', profile);
    expect(added[0].participants).toHaveLength(1);
    expect(added[1]).toBe(base[1]);
    const toggledOff = toggleEntryParticipant(added, 'a', 'dev1', profile);
    expect(toggledOff[0].participants).toHaveLength(0);
    const reordered = reorderEntryParticipant(added, 'a', 0, 0);
    expect(reordered[0].participants).toHaveLength(1);
  });
});

describe('entriesMissingParticipant', () => {
  it('lists the waiting entries without the phone', () => {
    const withPhone = { ...entry('a'), participants: [{ profileId: 'd', deviceId: 'd' }] };
    const without = { ...entry('b'), participants: [{ profileId: 'x', deviceId: 'x' }] };
    const none = entry('c');
    expect(entriesMissingParticipant([withPhone, without, none], 'd')).toEqual(['b', 'c']);
    expect(entriesMissingParticipant([], 'd')).toEqual([]);
  });
});
