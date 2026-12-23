import { useCallback, useMemo, useState } from 'react';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { guessArtMailbox } from '../logic/guessArtMailbox';
import { LocalGameEngine } from '../logic/engine';
import type { GameSnapshot, GuessArtGameRecord, GuessArtRound } from '../logic/types';

/**
 * State and handlers of the "share player links" dialog. The dialog follows the stored game:
 * it is read again whenever `shownGames` (the open game, the lobby list) brings a new version,
 * e.g. because an invited player joined, and after a share or "play here".
 */
export function useGuessArtShareDialog(
  language: string,
  shownGames: (GuessArtGameRecord | null)[],
  triggerLocalUpdate: () => void,
  reload: () => Promise<void>,
) {
  const [shareDialogOpen, setShareDialogOpen] = useState<boolean>(false);
  const [gameId, setGameId] = useState<string | null>(null);
  const shownGame = shownGames.find((g) => g && g.id === gameId);
  const load = useMemo(() => {
    void shownGame; // a new version was shown: read the game again
    return shareDialogOpen && gameId
      ? () => LocalGameEngine.getGameSnapshot(gameId, language)
      : null;
  }, [shareDialogOpen, gameId, shownGame, language]);
  const {
    data: shared,
    setData: setShared,
    reload: reloadShared,
  } = useAsyncResource<GameSnapshot | null>(load, null);

  const handlePlayersChanged = useCallback(async () => {
    triggerLocalUpdate();
    await Promise.all([reloadShared(), reload()]);
  }, [triggerLocalUpdate, reloadShared, reload]);

  const handleOpenShareLinks = useCallback(
    async (targetGame: GuessArtGameRecord | null, targetRound?: GuessArtRound | null) => {
      if (!targetGame) return;
      let snapshot: GameSnapshot = { game: targetGame, round: targetRound || null };
      try {
        snapshot = await LocalGameEngine.getGameSnapshot(targetGame.id, language);
      } catch (e) {
        console.warn('[GuessArt] Failed to load the game for share links:', e);
      }
      setShared(snapshot);
      setGameId(targetGame.id);
      setShareDialogOpen(true);

      if (snapshot.round) {
        try {
          await guessArtMailbox.publish(targetGame.id, snapshot);
        } catch (e) {
          console.warn('[GuessArt] Failed to publish snapshot on opening share dialog:', e);
        }
      }
    },
    [language, setShared],
  );

  const handleCloseShare = () => {
    setShareDialogOpen(false);
    triggerLocalUpdate();
  };

  return {
    shareDialogOpen,
    shareDialogGame: shared?.game ?? null,
    shareDialogRound: shared?.round ?? null,
    handlePlayersChanged,
    handleOpenShareLinks,
    handleCloseShare,
  };
}
