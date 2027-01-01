import { useCallback, useMemo, useState } from 'react';
import { mixDecks } from '../logic/deckMix';
import type { Deck } from '../logic/types';

/** The playlists a game with timelines draws from, and all of them as one deck. */
export interface DeckMix {
  chosen: readonly Deck[];
  deck: Deck;
  choose: (ids: ReadonlySet<string>) => void;
}

/** Starts with the playlist `first`; `decks` are the playlists of this device as they are now. */
export function useDeckMix(first: Deck, decks: readonly Deck[]): DeckMix {
  const [picked, setPicked] = useState<readonly Deck[]>([first]);
  // As they are now: a song may have been corrected since they were picked.
  const chosen = useMemo(
    () => picked.map((deck) => decks.find(({ id }) => id === deck.id) ?? deck),
    [picked, decks],
  );
  const deck = useMemo(() => mixDecks(chosen), [chosen]);
  const choose = useCallback(
    (ids: ReadonlySet<string>) => setPicked(decks.filter(({ id }) => ids.has(id))),
    [decks],
  );
  return { chosen, deck, choose };
}
