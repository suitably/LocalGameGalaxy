import { describe, expect, it } from 'vitest';
import { createMemoryTransport } from '../roomTransport';
import { SealedRoomPeer, type SealedGame } from './sealedRoomPeer';

const GAME: SealedGame<number, 'MOVE', number> = {
  reducer: (moves) => moves + 1,
  allows: () => true,
  playerIds: () => [],
  viewFor: (moves) => moves,
};

describe('a sealed host restored after a reload', () => {
  it('does not make a move twice that its restored state already contains', async () => {
    const transport = createMemoryTransport();
    const saved: (readonly string[])[] = [];
    const host = new SealedRoomPeer<number, 'MOVE', number>(GAME, {
      transport,
      channel: 'c',
      playerId: 'h',
      isHost: true,
      initialState: 1,
      initialHandled: ['early-1'],
      onChange: () => {},
      onState: (_state, handled) => saved.push(handled),
      keyPair: undefined,
    });
    host.start();
    const move = (id: string) =>
      transport.publish('c', { kind: 'action', from: 'g', action: 'MOVE', id });
    move('early-1');
    move('early-2');
    for (let i = 0; i < 6; i++) await host.idle();
    expect(host.current).toBe(2);
    expect(saved.at(-1)).toEqual(['early-1', 'early-2']);
  });
});
