import { useCallback, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { randomInt } from '../../../lib/secureRandom';
import { lookUpCard } from '../logic/cards';
import { songOfCard } from '../logic/additions';
import { listedSong } from '../logic/corrections';
import { changeAddedCard, loadDecks, saveAddedCard, saveCorrection } from '../logic/library';
import { cardRound, drawFromPlaylist, replaceSong, reveal } from '../logic/round';
import type { AddedCard, CardLookup, Deck, Round, Song } from '../logic/types';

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
      setRound((now) => {
        if (now?.source !== 'playlist') return now;
        // The deck as it is now: a song may have been corrected since the start.
        const deck = decks.find(({ id }) => id === now.deck.id) ?? now.deck;
        return drawFromPlaylist(deck, now.played, randomInt);
      }),
    [decks],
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
  /** Keeps a card no list has and starts its round. */
  const addCard = useCallback(async (card: AddedCard) => {
    await saveAddedCard(card);
    setRound(cardRound(songOfCard(card)));
  }, []);
  const showSolution = useCallback(() => setRound((now) => now && reveal(now)), []);
  /** Keeps `fixed` as the song of this round, now and later; null takes a correction back. */
  const correct = useCallback(
    async (fixed: Song | null) => {
      if (!round) return;
      const { added } = round.song;
      if (added && fixed) {
        await changeAddedCard(added, fixed);
        setRound((now) => now && replaceSong(now, fixed));
        return;
      }
      const listed = listedSong(round.song);
      await saveCorrection(round.song, fixed);
      const song = fixed ? { ...fixed, original: listed } : listed;
      setRound((now) => now && replaceSong(now, song));
    },
    [round],
  );
  const leave = useCallback(() => setRound(null), []);

  return {
    decks,
    isReady: stored !== undefined,
    round,
    playPlaylist,
    nextSong,
    playCard,
    addCard,
    showSolution,
    correct,
    leave,
  };
}
