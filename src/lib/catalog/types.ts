/**
 * The game catalogue: one entry per game, tool or place, the single source for every list a
 * screen shows (hub, party picker) [ID: LIB-CATALOG-TYPES]
 *
 * ADR-0011. Entries live next to their game (`src/games/<id>/definition.tsx`,
 * `src/games/tabletop/catalog.ts`); `src/lib/catalog/` only collects them and derives views.
 */
import type React from 'react';
import type { AreaId } from '../areas';
import type { PieceColor } from '../themeTokens';
import type { PartyGameType, PartyRouteContext } from './partyTypes';
import type { GameSettingsSectionDefinition } from '../gameSettingsTypes';

/** How a game can be played. Independent of where it is listed. */
export type Mode =
  | 'solo' // one person, one device
  | 'pass_and_play' // a group around one device
  | 'party_room' // everyone on their own device in a party room
  | 'async'; // turns over hours or days

/** `game`: something to play. `tool`: helps a real-world game (scores, draws). `place`: opens a hub of its own. */
type EntryKind = 'game' | 'tool' | 'place';

/** Kinds of table games, in the order of the party picker's table tab. */
export const TABLE_LISTINGS = ['starters', 'cards', 'dice', 'trackers'] as const;
type TableListing = (typeof TABLE_LISTINGS)[number];

/**
 * Where an entry is listed. Every entry but `hidden` has a hub tile (tools in their own section);
 * a table listing also puts it on the party picker's table tab. The Spieltisch page lists no
 * entry, only the user's own games (#2485).
 */
export type Listing = 'hub' | TableListing | 'hidden';

export interface CatalogEntry {
  id: string;
  kind: EntryKind;
  /** Area symbol and default colour (DESIGN.md §8.2). */
  area: AreaId;
  /** Accent colour where tiles carry one (party picker); defaults to the area colour. */
  color?: PieceColor;
  titleKey: string;
  /** Fallback title, also the product name when it is the same in every language. */
  title: string;
  descKey: string;
  modes: readonly Mode[];
  listing: Listing;
  /** Where a tile opens (usually its own page), or a Spieltisch game (rule script or preset) by id. */
  launch: { type: 'route'; route: string } | { type: 'tabletop' };
  /** Present when the party lobby can start it; tabletop entries start as `tabletop` + `gameId`. */
  party?: {
    gameType: PartyGameType;
    descKey?: string;
    /** Players the room needs before the lobby starts the game; default 1. */
    minPlayers?: number;
    /**
     * URL of the running party room. Default: `<launch.route>?room=<roomId>` for entries with
     * `launch.type === 'route'`.
     */
    route?: (ctx: PartyRouteContext) => string;
  };
  /**
   * Whether this device keeps a started, unfinished game that opens again with the tile (on the
   * shared device); the hub then says "Continue". Built with `savedGame`.
   */
  hasSavedGame?: () => boolean;
}

export interface GameRouteDefinition {
  path: string;
  component: React.ReactNode;
}

/** A catalogue entry with its own page. */
export interface GameDefinition extends CatalogEntry {
  launch: { type: 'route'; route: string };
  /** Route without leading slash, registered in `App.tsx`. */
  route: string;
  icon: React.ReactNode;
  component: React.ReactNode;
  settings?: { sections: GameSettingsSectionDefinition[] };
  /**
   * Mounted once around the whole app; only for state that must live outside the game's routes
   * (e.g. a TV sync that keeps running while the user is elsewhere).
   */
  appProvider?: React.ComponentType<{ children: React.ReactNode }>;
  nestedRoutes?: GameRouteDefinition[];
  standaloneRoutes?: GameRouteDefinition[];
  /**
   * Once opened, the page stays mounted (hidden) while the user is elsewhere in the app, so a
   * running session (music, connected phones) goes on (`KeepAliveGames`, `useRouteActive`).
   */
  keepAlive?: boolean;
}

/** A game the user made or imported, as the party picker lists it. */
export interface UserGameSummary {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  cardCount: number;
  /** Play-mode ids; the picker keeps games that list `party_multi_device`. */
  supportedModes: readonly string[];
}

/** Where saved user games of one party game type come from (a device-local store). */
export interface UserGameSource {
  gameType: PartyGameType;
  list: () => Promise<UserGameSummary[]>;
}
