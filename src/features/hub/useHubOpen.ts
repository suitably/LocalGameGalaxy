/**
 * Opens a hub tile: Spieltisch games ask how to play only for tabletop-engine games offering both ways; dice games and everything
 * else open their page [ID: HOOK-HUB-OPEN]
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SPIELTISCH_SECTIONS, type CatalogEntry } from '../../lib/catalog/types';
import {
  directModeOf,
  routeFor,
  toTableEntry,
  type PlayMode,
  type TableGameEntry,
} from '../../lib/catalog/tableCatalog';

const onSpieltisch = (e: CatalogEntry) =>
  (SPIELTISCH_SECTIONS as readonly string[]).includes(e.listing);

export function useHubOpen() {
  const navigate = useNavigate();
  const [choosing, setChoosing] = useState<TableGameEntry | null>(null);

  const open = (entry: CatalogEntry) => {
    if (onSpieltisch(entry)) {
      const table = toTableEntry(entry);
      // Open straight away when there is nothing to ask (`directModeOf`); else ask how to play.
      const mode = directModeOf(table);
      if (mode) navigate(routeFor(table, mode));
      else setChoosing(table);
      return;
    }
    if (entry.launch.type === 'route') navigate(entry.launch.route);
  };

  const choose = (mode: PlayMode) => {
    if (choosing) navigate(routeFor(choosing, mode));
    setChoosing(null);
  };

  return { open, choosing, choose, close: () => setChoosing(null) };
}
