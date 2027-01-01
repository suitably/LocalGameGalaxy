import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { addChips, placeVeto, takeBackVeto, takeDiscarded } from '../logic/chips';
import type { TimelineGame } from '../logic/types';

/** What the players do with chips in the running game. */
export interface ChipPlay {
  /** Gives chips, or takes them with a negative number. */
  add: (playerId: string, by: number) => void;
  veto: (playerId: string, gap: number) => void;
  takeBack: (gap: number) => void;
  /** The player on turn takes this song from the discard pile. */
  takeSong: (youtubeId: string) => void;
}

export const useChips = (setGame: Dispatch<SetStateAction<TimelineGame | null>>): ChipPlay =>
  useMemo(
    () => ({
      add: (playerId, by) => setGame((now) => now && addChips(now, playerId, by)),
      veto: (playerId, gap) =>
        setGame((now) => (now?.phase === 'vetoing' ? placeVeto(now, playerId, gap) : now)),
      takeBack: (gap) =>
        setGame((now) => (now?.phase === 'vetoing' ? takeBackVeto(now, gap) : now)),
      takeSong: (youtubeId) =>
        setGame((now) =>
          now?.mode === 'versus' && (now.phase === 'placing' || now.phase === 'revealed')
            ? takeDiscarded(now, youtubeId)
            : now,
        ),
    }),
    [setGame],
  );
