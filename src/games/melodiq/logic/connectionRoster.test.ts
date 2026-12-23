import { describe, expect, it } from 'vitest';
import { connectionRoster } from './connectionRoster';

describe('connectionRoster', () => {
  it('shows a player and their phone once, then the phones that came over the direct link', () => {
    const entries = connectionRoster(
      [
        { id: 'host', name: 'Hanna' },
        { id: 'p1', name: 'Ann' },
        { id: 'p2', name: 'Ben' },
      ],
      [
        { peerId: 'a', name: 'Ann K', hue: 10, deviceId: 'p1' },
        { peerId: 'b', name: 'Phone', hue: 20, deviceId: 'uuid' },
        { peerId: 'c', name: 'New' },
      ],
      'host',
    );
    expect(entries.map(({ name, isMe, roleId }) => [name, isMe, roleId])).toEqual([
      ['Hanna', true, null],
      ['Ann K', false, 'p1'],
      ['Ben', false, null],
      ['Phone', false, 'uuid'],
      ['New', false, 'c'],
    ]);
  });
});
