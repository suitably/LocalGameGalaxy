import { describe, expect, it } from 'vitest';
import { readVttMeta } from './pcioParser';

describe('readVttMeta (audit)', () => {
  it('reads an en-dash player range', () => {
    expect(readVttMeta({ info: { players: '2–6' } })).toMatchObject({
      minPlayers: 2,
      maxPlayers: 6,
    });
  });
});
