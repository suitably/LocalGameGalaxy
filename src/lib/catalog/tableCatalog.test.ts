import { describe, expect, it } from 'vitest';
import { directModeOf, playModesOf, routeFor, tableModesOf, toTableEntry } from './tableCatalog';
import type { Listing } from './types';
import { entriesIn } from './views';

const listed = (listing: Listing) => entriesIn(listing).map(toTableEntry);

describe('table catalog', () => {
  it('maps tabletop modes to shared device / own devices', () => {
    expect(playModesOf(['local_pass_and_play', 'solo'])).toEqual(['shared_device']);
    expect(playModesOf(['party_multi_device'])).toEqual(['own_devices']);
    expect(playModesOf(undefined)).toEqual(['shared_device', 'own_devices']);
  });

  it('maps catalogue modes to play modes', () => {
    expect(tableModesOf(['solo', 'pass_and_play', 'party_room'])).toEqual([
      'shared_device',
      'own_devices',
    ]);
    expect(tableModesOf(['pass_and_play'])).toEqual(['shared_device']);
    expect(tableModesOf(['async'])).toEqual([]);
  });

  it('opens tabletop games locally or through the party lobby with the game kept', () => {
    const cards = listed('starters')[0];
    expect(routeFor(cards, 'shared_device')).toBe('/games/tabletop?local=1&gameId=standard-cards');
    expect(routeFor(cards, 'own_devices')).toBe('/party?launch=tabletop&gameId=standard-cards');
  });

  it('opens dice games on their own route', () => {
    expect(listed('dice').map((g) => routeFor(g, 'shared_device'))).toEqual([
      '/games/kniffel',
      '/games/knister',
      '/games/qwixx',
    ]);
  });

  it('lists the card score tracker on its own route, one device only', () => {
    expect(listed('trackers').map((g) => [routeFor(g, 'shared_device'), g.modes])).toEqual([
      ['/games/cards', ['shared_device']],
    ]);
  });

  it('starts a dice game with everyone on their own device through the party lobby', () => {
    const knister = listed('dice').find((g) => g.id === 'knister')!;
    expect(knister.modes).toEqual(['shared_device', 'own_devices']);
    expect(routeFor(knister, 'own_devices')).toBe('/party?launch=knister');
  });
});

describe('directModeOf', () => {
  it('returns the only mode', () => {
    expect(directModeOf({ kind: 'tabletop', modes: ['own_devices'] })).toBe('own_devices');
  });
  it('opens route games with both modes on the shared device', () => {
    expect(directModeOf({ kind: 'route', modes: ['shared_device', 'own_devices'] })).toBe(
      'shared_device',
    );
  });
  it('asks for tabletop games with both modes', () => {
    expect(directModeOf({ kind: 'tabletop', modes: ['shared_device', 'own_devices'] })).toBeNull();
  });
});
