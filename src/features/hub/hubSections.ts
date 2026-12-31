/**
 * The hub's tiles: the games played recently, then one section per area, tools last [ID: LOGIC-HUB-SECTIONS]
 */
import type { ReactNode } from 'react';
import { AREAS, type AreaDefinition } from '../../lib/areas';
import type { CatalogEntry } from '../../lib/catalog/types';
import type { AreaFilter } from './HubAreaFilter';

/** A catalogue entry; entries with a page bring their own icon, Spieltisch games show the area symbol. */
export type HubGame = CatalogEntry & { icon?: ReactNode };

export interface HubSectionModel<E extends CatalogEntry> {
  /** `area` heads a game section; `tools` is the helpers section. */
  key: AreaDefinition['id'] | 'tools';
  area?: AreaDefinition;
  entries: E[];
}

export function hubSections<E extends CatalogEntry>(
  games: readonly E[],
  tools: readonly E[],
  area: AreaFilter,
  ownDevices: boolean,
): HubSectionModel<E>[] {
  const keep = (e: E) =>
    (area === 'all' || e.area === area) && (!ownDevices || e.modes.includes('party_room'));
  const sections: HubSectionModel<E>[] = AREAS.map((a) => ({
    key: a.id,
    area: a,
    entries: games.filter((e) => e.area === a.id && keep(e)),
  }));
  sections.push({ key: 'tools', entries: tools.filter(keep) });
  return sections.filter((s) => s.entries.length > 0);
}

/** One row of tiles on a phone. */
const RECENT_SHOWN = 4;

export interface RecentGame<E extends CatalogEntry> {
  entry: E;
  /** This device keeps a started game the tile goes on with. */
  saved: boolean;
}

/** The entries of `ids` (newest first) that still have a tile, as many as fit one row. */
export function recentGames<E extends CatalogEntry>(
  ids: readonly string[],
  entries: readonly E[],
): RecentGame<E>[] {
  return ids
    .flatMap((id) => entries.find((e) => e.id === id) ?? [])
    .slice(0, RECENT_SHOWN)
    .map((entry) => ({ entry, saved: entry.hasSavedGame?.() ?? false }));
}
