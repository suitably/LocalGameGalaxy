import { describe, expect, it } from 'vitest';
import type { HandledIds } from './earlyMoves';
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
    const saved: HandledIds[] = [];
    const host = new SealedRoomPeer<number, 'MOVE', number>(GAME, {
      transport,
      channel: 'c',
      playerId: 'h',
      isHost: true,
      initialState: 1,
      initialHandled: { g: ['early-1'] },
      onChange: () => {},
      onState: (_state, handled) => saved.push(handled),
      // In clear: which move counts is the same with boxes.
      supported: false,
      keyPair: undefined,
    });
    host.start();
    const move = (early: string) =>
      transport.publish('c', { kind: 'action', from: 'g', action: 'MOVE', early });
    move('early-1');
    move('early-2');
    for (let i = 0; i < 6; i++) await host.idle();
    expect(host.current).toBe(2);
    expect(saved.at(-1)).toEqual({ g: ['early-1', 'early-2'] });
  });
});
