/**
 * Tabletop games on the companion server: load, save, delete [ID: GAME-TABLETOP-SERVER-API]
 */
import { isNoAnswer } from '../../../lib/companion/companionErrorText';
import { companionRequest, jsonBody } from '../../../lib/companion/companionHttp';
import { getHelperUrl } from '../../../lib/companion/companionSettings';
import { validateAndSanitizeGame, type RawTabletopGameInput } from './gameValidator';
import { parsePcioFile } from './pcioParser';
import { prepareGameForServer, type PreparedGame } from './serverGameSnapshot';
import { replaceMediaUrls } from './serverMedia';
import type { TabletopGameDefinition, TabletopGameFormat } from './types';

export interface ServerGameEntry {
  id: string;
  name: string;
  author?: string;
  description?: string;
  widgetCount: number;
  cardCount: number;
  format?: TabletopGameFormat;
  updatedAt: number;
  /** Third-party import kept private to this server (#702); older servers omit it. */
  private?: boolean;
  /** Saved from the app, so it can be overwritten and deleted (older servers omit it). */
  saved?: boolean;
}

/** Images that no longer exist and are therefore missing in what was stored (#2268). */
export type MissingImages = Pick<PreparedGame, 'missingImages'>;

interface TabletopRawResponse {
  id: string;
  rawJson: string;
  assetMap: Record<string, string>;
}

/** A game this app saved (our own format) loads as is; anything else goes through the importer. */
export function isNativeGameDefinition(value: unknown): value is TabletopGameDefinition {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.supportedModes) &&
    !!v.widgets &&
    typeof v.widgets === 'object' &&
    !!v.table &&
    typeof v.table === 'object'
  );
}

export async function parseServerGame(
  serverId: string,
  rawJson: string,
  assetMap: Record<string, string>,
  fallbackName?: string,
): Promise<TabletopGameDefinition> {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    // the importer reports broken files itself
  }
  if (isNativeGameDefinition(parsed)) {
    // keyed by the server id, so playing and saving again address the same game
    return replaceMediaUrls(
      validateAndSanitizeGame({ ...parsed, id: serverId }, fallbackName),
      assetMap,
    );
  }
  // the same for imported files; `legacyId` finds what was stored under the importer's id (#1329)
  const game = await parsePcioFile(rawJson, { assetFiles: assetMap, fallbackName });
  return { ...game, id: serverId, legacyId: game.id };
}

/** `fallbackName`: name of a game whose file has none, in the app language. */
export async function loadServerGame(
  id: string,
  fallbackName?: string,
): Promise<TabletopGameDefinition> {
  const data = await companionRequest<TabletopRawResponse>(
    `/api/tabletop/games/${encodeURIComponent(id)}/raw`,
  );
  return parseServerGame(id, data.rawJson, data.assetMap, fallbackName);
}

/** Saves a new game (no id) or overwrites a saved one; returns the server's entry. */
export async function saveGameOnServer(
  game: TabletopGameDefinition,
  serverId?: string,
): Promise<ServerGameEntry & MissingImages> {
  // the stored id is ignored on load: the server's id replaces it (see parseServerGame)
  const { game: prepared, missingImages } = await prepareGameForServer(game, getHelperUrl());
  const entry = await companionRequest<ServerGameEntry>(
    serverId ? `/api/tabletop/games/${encodeURIComponent(serverId)}` : '/api/tabletop/games',
    jsonBody(serverId ? 'PUT' : 'POST', { game: prepared }),
  );
  return { ...entry, missingImages };
}

/**
 * Stores an imported Workshop game in the companion library for everyone who uses that
 * companion; the companion downloads its images (#702, maintainer decision 2026-11-15).
 * A re-import of the same Workshop item overwrites the stored game.
 */
export async function storeWorkshopGameOnServer(
  workshopId: string,
  game: TabletopGameDefinition,
): Promise<ServerGameEntry & MissingImages> {
  const { game: prepared, missingImages } = await prepareGameForServer(game, getHelperUrl());
  const entry = await companionRequest<ServerGameEntry>(
    `/api/tabletop/workshop/${encodeURIComponent(workshopId)}/import`,
    jsonBody('POST', { game: prepared }),
  );
  return { ...entry, missingImages };
}

export const deleteGameOnServer = (serverId: string) =>
  companionRequest<{ success: true }>(`/api/tabletop/games/${encodeURIComponent(serverId)}`, {
    method: 'DELETE',
  });

/** A table state on the server (#538); `mine` marks the caller's own saves. */
export interface ServerSaveEntry {
  id: string;
  gameId: string;
  name: string;
  ownerName: string;
  savedAt: number;
  mine: boolean;
}

export interface ServerSavePermissions {
  saveStates: boolean;
  saveTemplates: boolean;
}

export const listServerSaves = (gameId: string) =>
  companionRequest<{ saves: ServerSaveEntry[]; permissions: ServerSavePermissions }>(
    `/api/tabletop/saves?gameId=${encodeURIComponent(gameId)}`,
  );

export async function loadServerSave(id: string): Promise<TabletopGameDefinition> {
  const data = await companionRequest<{ game: RawTabletopGameInput }>(
    `/api/tabletop/saves/${encodeURIComponent(id)}`,
  );
  return validateAndSanitizeGame(data.game);
}

/** Stores a new save, or overwrites one's own when `saveId` is given. */
export async function saveStateOnServer(
  game: TabletopGameDefinition,
  name: string,
  saveId?: string,
): Promise<ServerSaveEntry & MissingImages> {
  const { game: prepared, missingImages } = await prepareGameForServer(game, getHelperUrl());
  const entry = await companionRequest<ServerSaveEntry>(
    saveId ? `/api/tabletop/saves/${encodeURIComponent(saveId)}` : '/api/tabletop/saves',
    jsonBody(saveId ? 'PUT' : 'POST', { name, gameId: game.id, game: prepared }),
  );
  return { ...entry, missingImages };
}

/**
 * Files the caller's own server saves of a game under its new id (#1356). Saves of others may
 * belong to an unrelated game with the same old id and stay. Every save is tried; rejects
 * afterwards when one could not be moved (an older server has no such route).
 */
export async function moveOwnServerSaves(gameId: string, newGameId: string): Promise<void> {
  if (gameId === newGameId) return;
  const { saves } = await listServerSaves(gameId);
  const moves = await Promise.allSettled(
    saves
      .filter((save) => save.mine)
      .map((save) =>
        companionRequest(
          `/api/tabletop/saves/${encodeURIComponent(save.id)}/game-id`,
          jsonBody('PUT', { gameId: newGameId }),
        ),
      ),
  );
  const failed = moves.find((move) => move.status === 'rejected');
  if (failed) throw failed.reason;
}

export const deleteServerSave = (id: string) =>
  companionRequest<{ success: true }>(`/api/tabletop/saves/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

/** Makes the current table the state every new table of this server game starts from. */
export async function saveTemplateOnServer(game: TabletopGameDefinition): Promise<MissingImages> {
  const { game: prepared, missingImages } = await prepareGameForServer(game, getHelperUrl());
  await companionRequest<{ success: true }>(
    `/api/tabletop/games/${encodeURIComponent(game.id)}/template`,
    jsonBody('PUT', { game: prepared }),
  );
  return { missingImages };
}

/** No answer from the server (down, offline, too late): shown as "not reachable", not as raw text. */
export const isServerUnreachable = (error: string | null | undefined): boolean =>
  Boolean(error && isNoAnswer(error));
