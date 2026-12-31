import { describe, expect, it } from 'vitest';
import {
  buildScreenRoute,
  gameListRoute,
  hostSeatFromRoster,
  parseTabletopRoute,
  rolePageQuery,
  tableLoadView,
  withHostSeat,
} from './tabletopRoute';

const parse = (q: string) => parseTabletopRoute(new URLSearchParams(q));

describe('gameListRoute (#2485)', () => {
  it("leads from the app's games to the hub, from own ones to the Spieltisch", () => {
    expect(gameListRoute('standard-cards')).toBe('/');
    expect(gameListRoute('skat')).toBe('/');
    expect(gameListRoute('my-own-game')).toBe('/games/tabletop');
  });
});

describe('parseTabletopRoute', () => {
  it('table-only host has no seat', () => {
    expect(parse('room=AB&role=tv')).toMatchObject({ isHost: true, seat: null, isScreen: false });
  });
  it('host with seat plays along', () => {
    expect(parse('room=AB&role=tv&seat=2')).toMatchObject({ isHost: true, seat: 2 });
  });
  it('phone controller keeps its seat', () => {
    expect(parse('room=AB&seat=1')).toMatchObject({ isHost: false, seat: 1 });
  });
  it('screen is a seatless spectator even with a seat param', () => {
    expect(parse('room=AB&role=screen&seat=1')).toMatchObject({
      isScreen: true,
      isSpectator: true,
      isHost: false,
      seat: null,
    });
  });
  it('rejects bad seats', () => {
    expect(parse('role=tv&seat=x').seat).toBeNull();
    expect(parse('role=tv&seat=-1').seat).toBeNull();
  });
});

describe('screen route and seat helpers', () => {
  it('builds the screen route', () => {
    expect(buildScreenRoute('AB', 'dice')).toBe('/games/tabletop?room=AB&gameId=dice&role=screen');
  });
  it('sets and removes the seat', () => {
    const p = new URLSearchParams('room=AB&role=tv');
    expect(withHostSeat(p, 1)).toBe('room=AB&role=tv&seat=1');
    expect(withHostSeat(new URLSearchParams('room=AB&role=tv&seat=1'), null)).toBe(
      'room=AB&role=tv',
    );
  });
  it('finds the host slot', () => {
    expect(hostSeatFromRoster([{ id: 'a', slot: 3 }], 'a')).toBe(3);
    expect(hostSeatFromRoster([{ id: 'a', spectator: true }], 'a')).toBe(0);
    expect(hostSeatFromRoster(null, 'a')).toBe(0);
  });
});

describe('tableLoadView', () => {
  const view = (q: string, loading: boolean, failed: boolean) =>
    tableLoadView({ route: parse(q), loading, failed });

  it('shows the table once it is loaded', () => {
    expect(view('room=AB&seat=1', true, false)).toBe('loading');
    expect(view('room=AB&seat=1', false, false)).toBe('table');
  });
  it('a phone that cannot load the game waits for the host snapshot (#927)', () => {
    expect(view('room=AB&seat=1', false, true)).toBe('waiting_for_host');
    expect(view('room=AB&role=spectator', false, true)).toBe('waiting_for_host');
    expect(view('room=AB&role=screen', false, true)).toBe('waiting_for_host');
  });
  it('the host and local play report the failed load', () => {
    expect(view('room=AB&role=tv', false, true)).toBe('error');
    expect(view('room=AB&role=tv&seat=0', false, true)).toBe('error');
    expect(view('local=1', false, true)).toBe('error');
  });
});

describe('rolePageQuery', () => {
  const query = (from: string, isHost: boolean, me?: { slot?: number; spectator?: boolean }) =>
    rolePageQuery(new URLSearchParams(from), isHost, me);

  it('shows the shared table to the new host and keeps its seat', () => {
    expect(query('room=R&seat=2', true)).toBe('room=R&seat=2&role=tv');
    expect(query('room=R&role=spectator', true)).toBe('room=R&role=tv');
  });

  it('turns a TV screen that hosted back into a screen', () => {
    const hosting = query('room=R&role=screen', true);
    expect(parse(hosting)).toMatchObject({ isHost: true });
    expect(query(hosting, false, { slot: 1 })).toBe('room=R&role=screen');
  });

  it('gives the old host its seat, or lets it watch', () => {
    expect(query('room=R&role=tv', false, { slot: 1 })).toBe('room=R&seat=1');
    expect(query('room=R&role=tv&seat=3', false, { slot: 1 })).toBe('room=R&seat=3');
    expect(query('room=R&role=tv', false, { spectator: true })).toBe('room=R&role=spectator');
  });
});
