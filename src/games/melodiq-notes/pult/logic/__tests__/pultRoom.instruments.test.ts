import { describe, expect, it } from 'vitest';
import { initialPultRoom, pultRoomReducer, type PultRoomState, type PultSong } from '../protocol';

const song = (key: string, inst: 'keyboard' | 'drums'): PultSong => ({
  key,
  title: key,
  parts: [{ id: 'p0', name: 'Part', inst, octaveBase: 60 }],
});
const staged = (): PultRoomState =>
  pultRoomReducer(initialPultRoom('stage'), {
    type: 'STAGE',
    song: song('a', 'keyboard'),
    play: 'idle',
  });

describe('pult room audit 2', () => {
  it('LR-11: a pult cannot join a part with another instrument than the part has', () => {
    const next = pultRoomReducer(staged(), {
      type: 'JOIN',
      member: { id: 'x', name: 'X', partId: 'p0', inst: 'drums' },
    });
    expect(next.members.every((m) => m.inst === 'keyboard')).toBe(true);
  });

  it('LR-12: after a song change a kept pult has the instrument of its part in the new song', () => {
    let s = pultRoomReducer(staged(), {
      type: 'JOIN',
      member: { id: 'x', name: 'X', partId: 'p0', inst: 'keyboard' },
    });
    s = pultRoomReducer(s, { type: 'STAGE', song: song('b', 'drums'), play: 'idle' });
    expect(s.members.every((m) => m.inst === 'drums')).toBe(true);
  });
});
