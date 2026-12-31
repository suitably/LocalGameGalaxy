/**
 * Game manager actions: server games and games on this device, with save-to-server [ID: HOOK-TABLETOP-MANAGER]
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLatestTask } from './useLatestTask';
import { useMissingImagesNotice } from './useMissingImagesNotice';
import { useTabletopGames } from './useTabletopGames';
import {
  deleteTabletopGame,
  getTabletopGame,
  listTabletopGames,
  saveTabletopGame,
} from '../logic/tabletopStorage';
import { TabletopError, tabletopErrorText } from '../logic/tabletopErrors';
import { exportGameFile, type GameFileFormat } from '../logic/tabletopExporter';
import { ShareBlockedError } from '../logic/shareRules';
import { replaceLegacyCopy } from '../logic/legacyGameId';
import { moveToServerId } from '../logic/moveToServerId';
import {
  deleteGameOnServer,
  moveOwnServerSaves,
  saveGameOnServer,
} from '../logic/tabletopServerApi';
import type { TabletopGameDefinition, TabletopGameSummary } from '../logic/types';

/** Where a listed game lives: the companion server's library or this device's IndexedDB. */
export type GameSource = 'server' | 'local';

/** The game that is being loaded, and what for. */
export interface OpeningGame {
  id: string;
  action: 'play' | 'edit';
}

/** The game in the editor and where it came from. */
interface EditedGame {
  game: TabletopGameDefinition;
  source: GameSource;
  id: string;
}

/** `error`: saving on the server failed; `store_failed`: saving on this device. */
type FailureKind = 'error' | 'store_failed' | 'import_failed' | 'delete_failed' | 'export_failed';

export type ManagerNotice =
  | { kind: 'saved'; name: string }
  | { kind: 'saved_copy'; name: string }
  /** `edited`: the game whose edits could not be stored; its editor says so while it is open. */
  | { kind: FailureKind; error: string; edited?: EditedGame }
  /** An export of a third-party import was refused (`shareRules.ts`). */
  | { kind: 'share_blocked' };

const isAbout = (notice: ManagerNotice | null, edited: EditedGame | null) =>
  edited !== null && notice !== null && 'edited' in notice && notice.edited === edited;

/** The user closed the folder picker without choosing one. */
const isPickerCancelled = (e: unknown) => e instanceof Error && e.name === 'AbortError';

export function useGameManager(open: boolean) {
  const { t } = useTranslation();
  const tellMissing = useMissingImagesNotice();
  const server = useTabletopGames();
  const { serverConnected, games: serverGames, reload, loadGameFromServer } = server;
  const [localGames, setLocalGames] = useState<TabletopGameSummary[]>([]);
  const [editing, setEditing] = useState<EditedGame | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [opening, setOpening] = useState<OpeningGame | null>(null);
  const { start: startOpening, cancel: abortOpening } = useLatestTask();
  const [notice, setNotice] = useState<ManagerNotice | null>(null);

  const reloadLocal = useCallback(() => {
    listTabletopGames()
      .then(setLocalGames)
      .catch(() => setLocalGames([]));
  }, []);
  useEffect(() => {
    if (open) reloadLocal();
  }, [open, reloadLocal]);

  /** Gives up the game that is still loading, so it no longer opens (#1300). */
  const cancelOpening = useCallback(() => {
    abortOpening();
    setOpening(null);
  }, [abortOpening]);
  useEffect(() => {
    if (open) return cancelOpening;
  }, [open, cancelOpening]);

  /** Runs `task` with the game shown as loading; resolves true if it is still wanted afterwards. */
  const whileOpening = async (
    game: OpeningGame,
    task: (signal: AbortSignal) => Promise<void>,
  ): Promise<boolean> => {
    const signal = startOpening();
    setOpening(game);
    try {
      await task(signal);
    } finally {
      if (!signal.aborted) setOpening(null);
    }
    return !signal.aborted;
  };

  const fetchFull = useCallback(
    async (id: string, source: GameSource): Promise<TabletopGameDefinition | null> => {
      if (source === 'server' && serverConnected) {
        try {
          return await loadGameFromServer(id);
        } catch {
          // fall back to a copy on this device
        }
      }
      return getTabletopGame(id);
    },
    [serverConnected, loadGameFromServer],
  );

  /** Runs an action for one game, with its card busy and failures shown as a notice. */
  const withBusy = async (
    id: string,
    task: () => Promise<ManagerNotice | null>,
    failed: FailureKind = 'error',
    edited?: EditedGame,
  ) => {
    setBusyId(id);
    setNotice(null);
    try {
      setNotice(await task());
    } catch (e) {
      setNotice({ kind: failed, error: tabletopErrorText(e, t), edited });
    } finally {
      setBusyId(null);
    }
  };

  /**
   * Moves a game from this device into the server library (playing it keeps a copy here again); its
   * saves and running tables stay on this device, under the server's id. The user's saves of it on
   * the server follow it; the game counts as moved even if they cannot (#1356).
   */
  const saveToServer = (id: string) =>
    withBusy(id, async () => {
      const full = await getTabletopGame(id);
      if (!full) throw new TabletopError('game_not_found');
      const entry = await saveGameOnServer(full);
      tellMissing(entry);
      await moveToServerId(id, entry.id);
      await moveOwnServerSaves(id, entry.id).catch((err) =>
        console.warn('[Tabletop] Server saves keep the old game id:', err),
      );
      reloadLocal();
      await reload();
      return { kind: 'saved', name: entry.name };
    });

  /**
   * Server games: saved ones are overwritten, read-only ones get a saved copy. The editor closes only
   * once the game is stored; a failure leaves it open with the edits (#2264).
   */
  const saveEdit = (game: TabletopGameDefinition) => {
    const current = editing;
    if (!current) return Promise.resolve();
    // the editor may show another game by then
    const closeEditor = () => setEditing((shown) => (shown === current ? null : shown));
    if (current.source === 'local' || !serverConnected) {
      const store = async () => {
        await saveTabletopGame(game);
        closeEditor();
        reloadLocal();
        return null;
      };
      return withBusy(current.id, store, 'store_failed', current);
    }
    const summary = serverGames.find((g) => g.id === current.id);
    const upload = async (): Promise<ManagerNotice> => {
      const entry = await saveGameOnServer(game, summary?.serverSaved ? current.id : undefined);
      tellMissing(entry);
      closeEditor();
      await reload();
      return { kind: summary?.serverSaved ? 'saved' : 'saved_copy', name: entry.name };
    };
    return withBusy(current.id, upload, 'error', current);
  };

  const remove = (id: string, source: GameSource) => {
    const task = async () => {
      if (source === 'local') {
        await deleteTabletopGame(id);
        reloadLocal();
        return null;
      }
      await deleteGameOnServer(id);
      // an offline copy is now a game that exists only on this device
      const copy = await getTabletopGame(id);
      if (copy) await saveTabletopGame(copy, false);
      reloadLocal();
      await reload();
      return null;
    };
    return withBusy(id, task, 'delete_failed');
  };

  /** Downloads a game as a file; its images are loaded into it first, which takes a moment. */
  const exportGame = (id: string, source: GameSource, format: GameFileFormat) => {
    const task = async (): Promise<ManagerNotice | null> => {
      const full = await fetchFull(id, source);
      if (!full) throw new TabletopError('game_not_found');
      try {
        tellMissing(await exportGameFile(full, format), 'file');
        return null;
      } catch (e) {
        if (e instanceof ShareBlockedError) return { kind: 'share_blocked' };
        throw e;
      }
    };
    return withBusy(id, task, 'export_failed');
  };

  const startEdit = (id: string, source: GameSource) =>
    whileOpening({ id, action: 'edit' }, async (signal) => {
      const game = await fetchFull(id, source);
      if (game && !signal.aborted) setEditing({ game, source, id });
    });

  const cancelEdit = () => {
    setEditing(null);
    setNotice((shown) => (isAbout(shown, editing) ? null : shown));
  };

  /**
   * Keeps a copy on this device before playing, so the game also runs offline. Resolves false when
   * the dialog was closed or another game picked meanwhile: then the game must not open.
   */
  const prepareToPlay = (id: string, source: GameSource): Promise<boolean> =>
    whileOpening({ id, action: 'play' }, async (signal) => {
      try {
        const full = await fetchFull(id, source);
        if (!full || signal.aborted) return;
        // a server that answers and does not list the game no longer has it
        await saveTabletopGame(full, source === 'server' || (serverConnected ? false : undefined));
        await replaceLegacyCopy(full);
      } catch {
        // playing still works from the server
      }
    });

  /** Stores the game of a picked folder; null when there is none to open (failed, closed, cancelled). */
  const importLocalFolder = async (): Promise<string | null> => {
    const signal = startOpening();
    setOpening(null);
    setNotice(null);
    try {
      const game = await server.pickLocalFolder();
      if (signal.aborted) return null;
      await saveTabletopGame(game);
      return signal.aborted ? null : game.id;
    } catch (e) {
      if (!signal.aborted && !isPickerCancelled(e)) {
        setNotice({ kind: 'import_failed', error: tabletopErrorText(e, t) });
      }
      return null;
    }
  };

  const editFailed = isAbout(notice, editing);

  return {
    server,
    // copies of server games (kept for offline play) are listed with the server's games
    localGames: localGames.filter((g) => !serverGames.some((s) => s.id === g.id)),
    editing: editing?.game ?? null,
    busyId,
    opening,
    cancelOpening,
    /** What the list shows; what went wrong in the open editor is `editNotice`. */
    notice: editFailed ? null : notice,
    editNotice: editFailed ? notice : null,
    clearNotice: () => setNotice(null),
    reloadLocal,
    saveToServer,
    saveEdit,
    cancelEdit,
    startEdit,
    remove,
    exportGame,
    prepareToPlay,
    importLocalFolder,
  };
}
