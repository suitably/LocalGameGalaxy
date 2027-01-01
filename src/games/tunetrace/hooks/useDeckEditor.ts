import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { changedFields } from '../logic/corrections';
import {
  deckRows,
  filterRows,
  freeNumber,
  hasCard,
  nextRow,
  searchRows,
  type DeckRow,
  type RowFilter,
} from '../logic/deckRows';
import {
  changeAddedCard,
  loadDecks,
  loadUnplayable,
  removeCard,
  restoreCard,
  saveCard,
  saveCorrection,
} from '../logic/library';
import type { Deck, Song, SongCard } from '../logic/types';

/** What the card form is about. */
export type CardTarget =
  | { type: 'edit'; row: DeckRow }
  | { type: 'new'; number: string }
  /** `song`: what the list says about a card it cannot play. */
  | { type: 'scanned'; card: SongCard; song?: Song };

const NO_VIDEOS: ReadonlySet<string> = new Set();

/**
 * The deck editor: its list, the card being edited and the camera of the quick entry. It starts
 * with the form of `firstCard`, which was scanned to create the deck.
 */
export function useDeckEditor(deck: Deck, firstCard?: SongCard) {
  const unplayable = useLiveQuery(() => loadUnplayable().catch(() => NO_VIDEOS), [], NO_VIDEOS);
  const rows = useMemo(() => deckRows(deck, unplayable), [deck, unplayable]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<RowFilter>('all');
  const searched = useDeferredValue(query);
  const visible = useMemo(
    () => searchRows(filterRows(rows, filter), searched),
    [rows, filter, searched],
  );
  const [target, setTarget] = useState<CardTarget | null>(
    firstCard ? { type: 'scanned', card: firstCard } : null,
  );
  /** Counts the saved cards: the next form is a new one, even for the number it offered before. */
  const [turn, setTurn] = useState(0);
  /** The camera is open; `saved` is the number of the card entered just before. */
  const [scanning, setScanning] = useState<{ saved?: string } | null>(null);

  const openRow = useCallback((row: DeckRow) => setTarget({ type: 'edit', row }), []);
  const addCard = () => {
    const number = freeNumber(rows);
    if (number) setTarget({ type: 'new', number });
  };
  const enterScanned = (card: SongCard, song?: Song) => {
    setScanning(null);
    setTarget({ type: 'scanned', card, song });
  };

  /** What "Save and next" opens after `number`; undefined at the end of the list. */
  const following = (now: CardTarget, number: string): CardTarget | undefined => {
    if (now.type === 'edit') {
      const row = nextRow(visible, number);
      return row && { type: 'edit', row };
    }
    const free = freeNumber(rows, number);
    return free ? { type: 'new', number: free } : undefined;
  };

  const store = async (now: CardTarget, number: string, song: Song) => {
    const before = now.type === 'edit' ? now.row.song : undefined;
    if (before && !changedFields(song, before).length) return;
    if (before?.added) return changeAddedCard(before.added, song);
    // A card without a video is none the list could play, so it is entered like a new one.
    if (before?.youtubeId) return saveCorrection(before, song);
    const known = Object.values(deck.cards).find(({ added }) => added?.region)?.added;
    const region = deck.region ?? (now.type === 'scanned' ? now.card.region : known?.region);
    await saveCard({ deck: deck.id, number, region, deckName: deck.name ?? deck.id, song });
  };

  /** `next` as it is after a save, which corrects the song on all its cards, not only on one. */
  const reread = async (next: CardTarget | undefined): Promise<CardTarget | undefined> => {
    if (next?.type !== 'edit') return next;
    // `deck` is still the one from before the save.
    const saved = (await loadDecks()).find(({ id }) => id === deck.id);
    const row = saved && deckRows(saved, unplayable).find((r) => r.number === next.row.number);
    return row && { type: 'edit', row };
  };

  /** Keeps the card; `goOn` opens the next one, or the camera after a scanned one. */
  const save = async (number: string, song: Song, goOn: boolean) => {
    if (!target) return;
    const next = goOn && target.type !== 'scanned' ? following(target, number) : undefined;
    await store(target, number, song);
    setTarget((await reread(next)) ?? null);
    setTurn((n) => n + 1);
    if (goOn && target.type === 'scanned') setScanning({ saved: number });
  };

  const remove = ({ number, song }: DeckRow) => removeCard({ deck: deck.id, number }, song);
  /** Back to what the list says; an added card is deleted. */
  const undo = async ({ number, song, change }: DeckRow) => {
    if (change === 'removed') await restoreCard({ deck: deck.id, number });
    else if (change === 'added') await removeCard({ deck: deck.id, number }, song);
    else await saveCorrection(song, null);
  };

  return {
    rows,
    visible,
    query,
    setQuery,
    filter,
    setFilter,
    target,
    turn,
    openRow,
    addCard,
    close: () => setTarget(null),
    hasNext: (number: string) =>
      target !== null && (target.type === 'scanned' || !!following(target, number)),
    isTaken: (number: string) => hasCard(rows, number),
    save,
    remove,
    undo,
    scanning,
    startScan: () => setScanning({}),
    stopScan: () => setScanning(null),
    enterScanned,
  };
}

export type DeckEditor = ReturnType<typeof useDeckEditor>;
