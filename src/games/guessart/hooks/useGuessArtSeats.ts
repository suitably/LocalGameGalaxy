/**
 * This device's seats in a GuessArt game (push, own channels, "joined" notice) [ID: HOOK-GUESSART-SEATS]
 */
import { useCallback } from 'react';
import { useSeatUpkeep } from '../../../modules/player-management';
import { LocalGameEngine } from '../logic/engine';
import { guessArtPublisher } from '../logic/guessArtMailbox';
import { playerAssignment } from '../logic/playerAssignment';
import type { GameSnapshot, GuessArtGameRecord, PlayerIdentity } from '../logic/types';

export function useGuessArtSeats(
  game: GuessArtGameRecord | null,
  /** App language, for the word in the snapshot given to `onSeatsSaved`. */
  language: string,
  onSeatsSaved: (snap: GameSnapshot) => void,
) {
  const gameId = game?.id;
  const persist = useCallback(
    async (players: (stored: PlayerIdentity[]) => PlayerIdentity[]) => {
      if (!gameId) return;
      const snap = await LocalGameEngine.updateGameDetails(gameId, { players }, language);
      onSeatsSaved(snap);
      guessArtPublisher.request(gameId);
    },
    [gameId, language, onSeatsSaved],
  );

  return useSeatUpkeep({
    game,
    // A turn borrowed with "play here" does not get push subscriptions on this device.
    pushPlayerIds: game
      ? playerAssignment
          .localPlayerIds(game)
          .filter((id) => !playerAssignment.isTurnClaimedTemporarily(game.id, id))
      : [],
    legacyLocalIds: game ? playerAssignment.legacyLocalIds(game) : [],
    persist,
  });
}
