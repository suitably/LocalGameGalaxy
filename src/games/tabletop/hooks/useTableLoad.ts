/**
 * Loads the game of the table page [ID: HOOK-TABLETOP-LOAD]
 *
 * Session → device game → starter JSON → server; a local template replaces the original. Only the
 * device that owns the state resumes its session and deals. A load that is no longer the page's
 * (another game was opened meanwhile) changes nothing (#1300).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { recordPlayedTabletop } from '../../../modules/party';
import { useLatestTask } from './useLatestTask';
import { resolveTableGame, type TableOrigin } from '../logic/gameSource';
import { createGameSourceLoaders } from '../logic/gameSourceLoaders';
import { decksToShuffleOnStart } from '../logic/startShuffle';
import { refreshServerMedia } from '../logic/serverMedia';
import { localizeLabels } from '../logic/localizeLabels';
import { deleteTabletopSession } from '../logic/tabletopStorage';
import { ruleScriptOf } from '../scripted/logic/scriptExport';
import type { TabletopAction } from '../logic/tabletopReducer';

interface Options {
  gameId: string;
  roomId: string | null;
  isLocal: boolean;
  /** Whether the URL names this page the owner of the state (host or local play). */
  ownsState: boolean;
  saveKey: string;
  dispatch: Dispatch<TabletopAction>;
}

export function useTableLoad({ gameId, roomId, isLocal, ownsState, saveKey, dispatch }: Options) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [origin, setOrigin] = useState<TableOrigin | null>(null);

  const load = useCallback(
    async (owns: boolean, signal: AbortSignal) => {
      const resolved = await resolveTableGame(
        gameId,
        createGameSourceLoaders(gameId, owns ? saveKey : null),
      );
      // what was stored here may name images by an address or token the server no longer has
      if (resolved && !(resolved.origin === 'server' && resolved.startedFrom === 'original')) {
        resolved.game = await refreshServerMedia(gameId, resolved.game);
      }
      if (signal.aborted) return;
      // A game file naming a built-in rule script plays with enforced rules.
      const scriptId = resolved && ruleScriptOf(resolved.game);
      if (scriptId) {
        const next = new URLSearchParams(searchParams);
        next.set('gameId', scriptId);
        navigate({ search: next.toString() }, { replace: true });
        return;
      }
      if (!resolved) throw new Error(t('games.tabletop.load_error', { gameId }));
      setOrigin(resolved.origin);
      const game = localizeLabels(resolved.game, (key, options) => String(t(key, options)));
      if (roomId && owns && (resolved.origin === 'device' || resolved.origin === 'server')) {
        // the untranslated name, so two hosts with other languages name the game alike
        const { name, author, updatedAt } = resolved.game;
        void recordPlayedTabletop(roomId, {
          id: gameId,
          origin: resolved.origin,
          name,
          author,
          updatedAt,
        });
      }
      dispatch({ type: 'LOAD_GAME', payload: game });
      // Phones take the host's state; only the owner deals a fresh game (#670).
      if (owns) {
        for (const deckId of decksToShuffleOnStart(game, resolved.startedFrom)) {
          dispatch({ type: 'SHUFFLE_DECK', payload: { deckId } });
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveKey derives from these
    [gameId, roomId, isLocal],
  );
  // Read when loading, so a role change does not load again and replace the running table.
  const owns = useRef(ownsState);
  useEffect(() => {
    owns.current = ownsState;
  }, [ownsState]);
  const loadPage = useCallback((signal: AbortSignal) => load(owns.current, signal), [load]);
  const table = useAsyncResource<void>(roomId || isLocal ? loadPage : null, undefined);

  /** Deals the game from the beginning on a device that opened as a follower. */
  const { setError } = table;
  const { start: startDeal, cancel: cancelDeal } = useLatestTask();
  useEffect(() => cancelDeal, [load, cancelDeal]);
  const dealFresh = useCallback(async () => {
    const signal = startDeal();
    const settle = (error: unknown) => {
      if (!signal.aborted) setError(error);
    };
    await deleteTabletopSession(saveKey);
    await load(true, signal).then(() => settle(null), settle);
  }, [load, saveKey, setError, startDeal]);

  return {
    origin,
    loading: table.loading,
    reloadGame: table.reload,
    setError,
    error: table.error
      ? table.error instanceof Error
        ? table.error.message
        : String(table.error)
      : null,
    dealFresh,
  };
}
