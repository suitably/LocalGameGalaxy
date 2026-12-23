/**
 * Views of the game catalogue: every list a screen shows is one of these (ADR-0011)
 * [ID: LIB-CATALOG-VIEWS]
 */
import { AREAS } from '../areas';
import { piecePalette } from '../themeTokens';
import type { PartyGameType, PartyRouteContext } from './partyTypes';
import { CATALOG, ROUTE_GAMES, USER_GAME_SOURCES } from './entries';
import type { CatalogEntry, Listing, UserGameSummary } from './types';

const listed = (e: CatalogEntry) => e.listing !== 'hidden';
/** Places (the Spieltisch) close their area, after its games. */
const placesLast = (a: CatalogEntry, b: CatalogEntry) =>
  Number(a.kind === 'place') - Number(b.kind === 'place');

/** Game tiles of the hub (Spieltisch games included), in catalogue order, places last. */
export const hubGames = (): CatalogEntry[] =>
  CATALOG.filter((e) => listed(e) && e.kind !== 'tool').sort(placesLast);

/** Tool tiles of the hub (score keepers, draws), shown apart from the games. */
export const hubTools = (): CatalogEntry[] => CATALOG.filter((e) => listed(e) && e.kind === 'tool');

/** Entries listed in one place (a Spieltisch section, the hub, or hidden ones). */
export const entriesIn = (listing: Listing): CatalogEntry[] =>
  CATALOG.filter((e) => e.listing === listing);

export const findEntry = (id: string | null | undefined): CatalogEntry | undefined =>
  id ? CATALOG.find((e) => e.id === id) : undefined;

/** Accent colour (hex) of an entry: its own, else its area's. */
export function entryColor(entry: Pick<CatalogEntry, 'area' | 'color'>): string {
  const key = entry.color ?? AREAS.find((a) => a.id === entry.area)?.color ?? 'pink';
  return piecePalette[key];
}

/**
 * Party picker tabs: `party` = games made for a room (the hub games: party, music, puzzles),
 * `table` = card, board and dice games.
 */
export type PartyPickerTab = 'party' | 'table';

export function partyPickerEntries(tab: PartyPickerTab): CatalogEntry[] {
  // Hub games (party, music, puzzles) on the party tab; what the Spieltisch lists on the table tab.
  const inTab = (e: CatalogEntry) => (e.listing === 'hub') === (tab === 'party');
  // The table tab follows the Spieltisch order (starters, cards, dice), like the Spieltisch.
  const order = (e: CatalogEntry) => ['starters', 'cards', 'dice'].indexOf(e.listing);
  const entries = CATALOG.filter((e) => e.party && inTab(e));
  return tab === 'table' ? [...entries].sort((a, b) => order(a) - order(b)) : entries;
}

/** Party game types the lobby starts by `launch=<type>` alone (tabletop also needs `gameId`). */
export const launchablePartyTypes = (): PartyGameType[] =>
  ROUTE_GAMES.flatMap((g) => (g.party ? [g.party.gameType] : []));

/**
 * URL of the running party room of a game type: the entry's own `party.route`, else
 * `<launch.route>?room=<roomId>`; `null` when no entry has the type.
 */
export function partyGameRoute(gameType: PartyGameType, ctx: PartyRouteContext): string | null {
  const entry = CATALOG.find((e) => e.party?.gameType === gameType);
  if (!entry?.party) return null;
  if (entry.party.route) return entry.party.route(ctx);
  return entry.launch.type === 'route' ? `${entry.launch.route}?room=${ctx.roomId}` : null;
}

/** The entry a party room plays: a Spieltisch game by `gameId`, else the route game of the type. */
export function partyEntry(
  gameType: PartyGameType | null | undefined,
  gameId?: string | null,
): CatalogEntry | undefined {
  if (gameType === 'tabletop') return findEntry(gameId);
  return ROUTE_GAMES.find((g) => g.party?.gameType === gameType);
}

/** Players a room needs before the lobby starts the game (`party.minPlayers`, else 1). */
export const partyMinPlayers = (
  gameType: PartyGameType | null | undefined,
  gameId?: string | null,
): number => partyEntry(gameType, gameId)?.party?.minPlayers ?? 1;

/** Saved user games of a party game type (empty when the type has no source). */
export const listUserGames = async (gameType: PartyGameType): Promise<UserGameSummary[]> =>
  (await USER_GAME_SOURCES.find((s) => s.gameType === gameType)?.list()) ?? [];
