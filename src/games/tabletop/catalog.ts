/**
 * Catalogue entries of the Spieltisch games without a page of their own: presets of the free
 * table and the rule-scripted card games (ADR-0011) [ID: CATALOG-TABLETOP]
 *
 * Pure data; ids match `scriptRegistry.ts` (card games) and the built-in presets.
 */
import type { CatalogEntry, UserGameSource } from '../../lib/catalog/types';
import { savedGame } from '../../lib/catalog/savedGame';
import type { AreaId } from '../../lib/areas';
import { tabletopPartyRoute } from './logic/partyRoute';
import { isStartedSession, LOCAL_SCOPE, sessionKey } from './scripted/logic/savedSession';
import type { PieceColor } from '../../lib/themeTokens';

const TABLE_MODES = ['pass_and_play', 'party_room'] as const;

const starter = (id: string, i18n: string, title: string, area: AreaId, color: PieceColor) =>
  ({
    id,
    kind: 'game',
    area,
    color,
    titleKey: `games.tabletop.${i18n}_title`,
    title,
    descKey: `games.tabletop.${i18n}_desc`,
    modes: TABLE_MODES,
    listing: 'starters',
    launch: { type: 'tabletop' },
    party: { gameType: 'tabletop', route: tabletopPartyRoute },
  }) satisfies CatalogEntry;

/** `minPlayers` repeats the rule script's number (checked by `catalog.test.ts`). */
const cardGame = (id: string, title: string, color: PieceColor, minPlayers = 2) =>
  ({
    id,
    kind: 'game',
    area: 'cards',
    color,
    titleKey: `games.tabletop.scripted.games.${id}.title`,
    title,
    descKey: `games.tabletop.scripted.games.${id}.desc`,
    modes: TABLE_MODES,
    listing: 'cards',
    launch: { type: 'tabletop' },
    party: { gameType: 'tabletop', route: tabletopPartyRoute, minPlayers },
    hasSavedGame: savedGame(sessionKey(id, LOCAL_SCOPE), isStartedSession),
  }) satisfies CatalogEntry;

export const TABLETOP_ENTRIES: CatalogEntry[] = [
  starter('standard-cards', 'standard_cards', 'Standard Kartendeck (52)', 'cards', 'blue'),
  // Cups are hands: pass and play keeps them hidden between players.
  starter('liars-dice', 'liars_dice', "Liar's Dice / Perudo", 'dice', 'orange'),
  starter('checkers', 'checkers', 'Dame / Checkers', 'puzzle', 'green'),
  cardGame('schwimmen', 'Schwimmen', 'teal'),
  cardGame('durak', 'Durak', 'red'),
  cardGame('arschloch', 'Arschloch', 'purple', 3),
  cardGame('skat', 'Skat', 'blue', 3),
  cardGame('maumau', 'Mau-Mau', 'orange'),
  cardGame('schwarzer-peter', 'Schwarzer Peter', 'green'),
  cardGame('golf', 'Golf', 'teal'),
  cardGame('cabo', 'Tiefstapler', 'purple'),
];

/** Saved Spieltisch games; the Dexie store loads on first use, not with the catalogue. */
export const TABLETOP_USER_GAMES: UserGameSource = {
  gameType: 'tabletop',
  list: () => import('./logic/tabletopStorage').then((m) => m.listTabletopGames()),
};
