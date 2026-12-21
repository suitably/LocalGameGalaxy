import { describe, expect, it } from 'vitest';
import { tabletopPartyRoute } from './partyRoute';

const ctx = { roomId: 'R1', isHost: false, seat: 2, spectator: false, trackers: [] as string[] };

describe('tabletopPartyRoute', () => {
  it('sends the host to the TV view', () => {
    expect(tabletopPartyRoute({ ...ctx, isHost: true, tabletopGameId: 'g' })).toBe(
      '/games/tabletop?room=R1&gameId=g&role=tv',
    );
  });
  it('sends a player to their seat and defaults the game', () => {
    expect(tabletopPartyRoute(ctx)).toBe('/games/tabletop?room=R1&gameId=standard-cards&seat=2');
  });
  it('clamps negative seats to 0', () => {
    expect(tabletopPartyRoute({ ...ctx, seat: -1 })).toContain('&seat=0');
  });
  it('makes non-host spectators read-only, but the host never', () => {
    expect(tabletopPartyRoute({ ...ctx, spectator: true })).toContain('&role=spectator');
    expect(tabletopPartyRoute({ ...ctx, spectator: true, isHost: true })).toContain('&role=tv');
  });
});
