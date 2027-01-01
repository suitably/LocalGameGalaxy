/**
 * Named table states: save, list, load and delete them on this device or the companion
 * server, and store the table as a server game's default template (#538) or, for device-only
 * and starter games, as this device's default template (#547) [ID: HOOK-TABLETOP-SAVES]
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  deleteLocalTemplate,
  deleteNamedSave,
  getLocalTemplate,
  getNamedSave,
  isServerCopy,
  listNamedSaves,
  putLocalTemplate,
  putNamedSave,
  saveTabletopGame,
  type TabletopNamedSaveMeta,
} from '../logic/tabletopStorage';
import {
  deleteServerSave,
  listServerSaves,
  loadServerSave,
  saveStateOnServer,
  saveTemplateOnServer,
  type ServerSaveEntry,
  type ServerSavePermissions,
} from '../logic/tabletopServerApi';
import { listUnderBothIds } from '../logic/legacyGameId';
import { TabletopError, tabletopErrorText } from '../logic/tabletopErrors';
import { refreshServerMedia } from '../logic/serverMedia';
import { useLatestTask } from './useLatestTask';
import { useMissingImagesNotice } from './useMissingImagesNotice';
import { supportsLocalTemplate, type TableOrigin } from '../logic/gameSource';
import type { TabletopGameDefinition } from '../logic/types';
import { generateUUID } from '../../../lib/uuid';
import { companionConnection } from '../../../lib/companion/companionSettings';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';

export type SaveTarget = 'local' | 'server';

const NO_RIGHTS: ServerSavePermissions = { saveStates: false, saveTemplates: false };
const newId = generateUUID;

/** The free name the server proposes with a 409 name clash; null for any other error. */
const nameClash = (e: unknown): { suggestion?: string } | null => {
  if (!(e instanceof CompanionRequestError) || e.status !== 409) return null;
  const { suggestion } = (e.body ?? {}) as { suggestion?: unknown };
  return { suggestion: typeof suggestion === 'string' ? suggestion : undefined };
};

type Result<T> = { ok: true; value: T } | { ok: false; error: unknown };
interface SaveLists {
  local: Result<TabletopNamedSaveMeta[]>;
  /** null when no companion server is configured. */
  server: Result<Awaited<ReturnType<typeof loadServerSaves>>> | null;
  /** Whether this device has a default template; null while the game's origin is unknown. */
  localTemplate: Result<boolean> | null;
}

const settle = <T>(promise: Promise<T>): Promise<Result<T>> =>
  promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );

/** The server's saves and the caller's rights, which do not depend on the game. */
const loadServerSaves = async (gameId: string, legacyId: string | undefined) => {
  let permissions: ServerSavePermissions | undefined;
  const list = async (id: string) => {
    const answer = await listServerSaves(id);
    permissions = answer.permissions;
    return answer.saves;
  };
  return { saves: await listUnderBothIds(list, gameId, legacyId), permissions };
};

const loadLists = async (
  gameId: string,
  legacyId: string | undefined,
  withServer: boolean,
  withTemplate: boolean,
): Promise<SaveLists> => {
  const [local, server, localTemplate] = await Promise.all([
    settle(listUnderBothIds(listNamedSaves, gameId, legacyId)),
    withServer ? settle(loadServerSaves(gameId, legacyId)) : Promise.resolve(null),
    withTemplate
      ? settle(getLocalTemplate(gameId).then((tpl) => tpl !== null))
      : Promise.resolve(null),
  ]);
  return { local, server, localTemplate };
};

export function useTableSaves(
  game: TabletopGameDefinition,
  origin: TableOrigin | null,
  onLoad: (game: TabletopGameDefinition) => void,
  active: boolean,
) {
  const { t } = useTranslation();
  const tellMissing = useMissingImagesNotice();
  const { id: gameId, legacyId } = game;
  const serverAvailable = companionConnection() !== null;
  const localTemplateAllowed = supportsLocalTemplate(origin);
  // a server game can have one from the time its offline copy counted as a device game (#1348)
  const templateKnown = origin !== null;
  const [hasLocalTemplate, setHasLocalTemplate] = useState(false);
  const [localSaves, setLocalSaves] = useState<TabletopNamedSaveMeta[]>([]);
  const [serverSaves, setServerSaves] = useState<ServerSaveEntry[]>([]);
  const [permissions, setPermissions] = useState<ServerSavePermissions>(NO_RIGHTS);
  const [busy, setBusy] = useState(false);
  /** The save that is being loaded onto the table. */
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const { start: startLoad, cancel: cancelLoad } = useLatestTask();
  const [error, setError] = useState<string | null>(null);
  /** Why listing failed, as thrown: on this device, and on the server (offline, or too old). */
  const [localFailure, setLocalFailure] = useState<unknown>(null);
  const [serverFailure, setServerFailure] = useState<unknown>(null);

  const applyLists = useCallback((lists: SaveLists) => {
    if (lists.local.ok) setLocalSaves(lists.local.value);
    setLocalFailure(lists.local.ok ? null : lists.local.error);
    setHasLocalTemplate(lists.localTemplate?.ok === true && lists.localTemplate.value);
    if (lists.server === null) return;
    if (lists.server.ok) {
      setServerSaves(lists.server.value.saves);
      setPermissions(lists.server.value.permissions ?? NO_RIGHTS);
      setServerFailure(null);
    } else {
      // local saves keep working without the server
      setServerSaves([]);
      setPermissions(NO_RIGHTS);
      setServerFailure(lists.server.error);
    }
  }, []);

  const refresh = useCallback(
    () => loadLists(gameId, legacyId, serverAvailable, templateKnown).then(applyLists),
    [gameId, legacyId, serverAvailable, templateKnown, applyLists],
  );

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    loadLists(gameId, legacyId, serverAvailable, templateKnown).then((lists) => {
      if (!cancelled) applyLists(lists);
    });
    return () => {
      cancelled = true;
    };
  }, [active, gameId, legacyId, serverAvailable, templateKnown, applyLists]);

  // Closing the dialog or changing the game gives up the save still loading (#1300).
  useEffect(() => cancelLoad, [active, gameId, cancelLoad]);

  /** Runs one action with busy/error handling; resolves true on success. */
  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
      return true;
    } catch (e) {
      const clash = nameClash(e);
      if (!clash) setError(tabletopErrorText(e, t));
      else {
        // somebody else took the name: list their save, so the form sees it too
        await refresh();
        setError(
          clash.suggestion
            ? t('games.tabletop.saves.nameTakenSuggestion', { name: clash.suggestion })
            : t('games.tabletop.saves.nameTaken'),
        );
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = (target: SaveTarget, name: string, overwriteId?: string) =>
    run(() =>
      target === 'local'
        ? putNamedSave({ id: overwriteId ?? newId(), gameId, name: name.trim(), game })
        : saveStateOnServer(game, name.trim(), overwriteId).then(tellMissing),
    );

  /** Puts a save on the table; resolves true when it is there, false when given up or failed. */
  const load = async (target: SaveTarget, id: string): Promise<boolean> => {
    const signal = startLoad();
    const giveUp = () => {
      setLoadingId(null);
      setBusy(false);
    };
    signal.addEventListener('abort', giveUp);
    setLoadingId(id);
    setBusy(true);
    setError(null);
    try {
      const saved = target === 'local' ? (await getNamedSave(id))?.game : await loadServerSave(id);
      if (!saved) throw new TabletopError('save_not_found');
      const loaded = await refreshServerMedia(gameId, saved);
      if (signal.aborted) return false;
      // keep the id of the running game, so autosave and resume stay on this table
      onLoad({ ...loaded, id: gameId, legacyId });
      return true;
    } catch (e) {
      if (!signal.aborted) setError(tabletopErrorText(e, t));
      return false;
    } finally {
      signal.removeEventListener('abort', giveUp);
      if (!signal.aborted) giveUp();
    }
  };

  const remove = (target: SaveTarget, id: string) =>
    run(() => (target === 'local' ? deleteNamedSave(id) : deleteServerSave(id)));

  /** The new default also replaces what this device would start the game from instead (#1348). */
  const saveTemplate = () =>
    run(async () => {
      tellMissing(await saveTemplateOnServer(game));
      await deleteLocalTemplate(gameId);
      if (await isServerCopy(gameId)) await saveTabletopGame(game);
    });
  const saveLocalTemplate = () => run(() => putLocalTemplate(game));
  const resetLocalTemplate = () => run(() => deleteLocalTemplate(gameId));

  const failureText = (failure: unknown) =>
    failure === null ? null : tabletopErrorText(failure, t);

  return {
    serverAvailable,
    localSaves,
    serverSaves,
    permissions,
    busy,
    loadingId,
    error: error ?? failureText(localFailure),
    serverError: failureText(serverFailure),
    save,
    load,
    remove,
    saveTemplate,
    localTemplateAllowed,
    hasLocalTemplate,
    saveLocalTemplate,
    resetLocalTemplate,
  };
}

export type TableSaves = ReturnType<typeof useTableSaves>;
