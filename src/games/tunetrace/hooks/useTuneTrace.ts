import { useCallback, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { randomInt } from '../../../lib/secureRandom';
import { lookUpCard } from '../logic/cards';
import { loadDecks } from '../logic/library';
import { cardRound, drawFromPlaylist, reveal } from '../logic/round';
import type { CardLookup, Deck, Round } from '../logic/types';

const NO_DECKS: Deck[] = [];

/** Decks of this device and the round being played (null on the start screen). */
export function useTuneTrace() {
  // Undefined until the device's storage has answered.
  const stored = useLiveQuery(() => loadDecks().catch(() => NO_DECKS), []);
  const decks = stored ?? NO_DECKS;
  const [round, setRound] = useState<Round | null>(null);

  const playPlaylist = useCallback(
    (deck: Deck) => setRound(drawFromPlaylist(deck, [], randomInt)),
    [],
  );
  const nextSong = useCallback(
    () =>
      setRound((now) =>
        now?.source === 'playlist' ? drawFromPlaylist(now.deck, now.played, randomInt) : now,
      ),
    [],
  );
  /** Starts the round of a scanned card, or says why there is none. `just` holds new decks. */
  const playCard = useCallback(
    (code: string, just: readonly Deck[] = NO_DECKS): CardLookup => {
      const found = lookUpCard(code, [...just, ...decks]);
      if (found.type === 'song') setRound(cardRound(found.song));
      return found;
    },
    [decks],
  );
  const showSolution = useCallback(() => setRound((now) => now && reveal(now)), []);
  const leave = useCallback(() => setRound(null), []);

  return {
    decks,
    isReady: stored !== undefined,
    round,
    playPlaylist,
    nextSong,
    playCard,
    showSolution,
    leave,
  };
}
