import { describe, expect, it, vi } from 'vitest';
import type { PartyGameType, PartyRouteContext } from './partyTypes';

// Melodiq reads `window.location` at import time; the node test environment has no window.
vi.stubGlobal('window', { location: { search: '' } });

const ctx = (over: Partial<PartyRouteContext> = {}): PartyRouteContext => ({
  roomId: 'ABCD',
  isHost: true,
  seat: 2,
  spectator: false,
  trackers: [],
  ...over,
});

describe('partyGameRoute', () => {
  it('resolves a route for every party game the lobby can start', async () => {
    const { launchablePartyTypes, partyGameRoute } = await import('./views');
    const types: PartyGameType[] = [...launchablePartyTypes(), 'tabletop'];
    for (const type of types) expect(partyGameRoute(type, ctx()), type).not.toBeNull();
  });

  it('defaults to the entry route with the room', async () => {
    const { partyGameRoute } = await import('./views');
    expect(partyGameRoute('imposter', ctx())).toBe('/games/imposter?room=ABCD');
    expect(partyGameRoute('kniffel', ctx({ isHost: false }))).toBe('/games/kniffel?room=ABCD');
  });

  it('uses the explicit route of garticphone', async () => {
    const { partyGameRoute } = await import('./views');
    expect(partyGameRoute('garticphone', ctx())).toBe('/games/garticphone?room=ABCD');
  });

  it('builds the melodiq phone route with trackers', async () => {
    const { partyGameRoute } = await import('./views');
    expect(partyGameRoute('melodiq', ctx())).toBe('/games/melodiq?room=ABCD');
    expect(partyGameRoute('melodiq', ctx({ isHost: false, trackers: ['wss://a b'] }))).toBe(
      '/games/melodiq?role=client&party=ABCD&tracker=wss%3A%2F%2Fa%20b',
    );
    expect(partyGameRoute('melodiq-notes', ctx({ isHost: false }))).toBe(
      '/games/melodiq-notes?pult=ABCD',
    );
  });

  it('builds tabletop tv, seat and spectator routes', async () => {
    const { partyGameRoute } = await import('./views');
    const base = '/games/tabletop?room=ABCD&gameId=skat';
    const g = { tabletopGameId: 'skat' };
    expect(partyGameRoute('tabletop', ctx(g))).toBe(`${base}&role=tv`);
    expect(partyGameRoute('tabletop', ctx({ ...g, isHost: false }))).toBe(`${base}&seat=2`);
    expect(partyGameRoute('tabletop', ctx({ ...g, isHost: false, spectator: true }))).toBe(
      `${base}&role=spectator`,
    );
    expect(partyGameRoute('tabletop', ctx())).toContain('gameId=standard-cards');
  });

  it('returns null for an unknown type', async () => {
    const { partyGameRoute } = await import('./views');
    expect(partyGameRoute('nope' as PartyGameType, ctx())).toBeNull();
  });
});
