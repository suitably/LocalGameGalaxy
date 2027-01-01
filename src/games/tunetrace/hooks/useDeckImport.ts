import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { decodeText } from '../logic/csv';
import { parseDeckFiles } from '../logic/deckFiles';
import { fetchCatalogue, fetchDecks } from '../logic/deckSource';
import { withOwnChanges } from '../logic/library';
import { storeDecks } from '../logic/restore';
import type { Deck, DeckOffer, LoadedDeck } from '../logic/types';

interface Loaded {
  decks: LoadedDeck[];
  failed?: DeckOffer[];
  /** The collection does not have the deck; the caller says so. */
  isUnknown?: boolean;
}

/** Puts decks on this device, from the online collection or from files; toasts tell the result. */
export function useDeckImport() {
  const { t } = useTranslation();
  const notify = useNotify();
  const [busy, setBusy] = useState(false);

  /** Runs one import; resolves with the decks that are now on the device. */
  const run = useCallback(
    async (load: () => Promise<Loaded>, problem: string) => {
      setBusy(true);
      try {
        const { decks, failed = [], isUnknown } = await load();
        if (decks.length) {
          await storeDecks(decks);
          notify(t('games.tunetrace.import.done', { count: decks.length }), 'success');
        }
        if (failed.length) {
          const names = failed.map(({ name }) => name).join(', ');
          notify(t('games.tunetrace.import.incomplete', { names }), 'error');
        } else if (!decks.length && !isUnknown) {
          notify(problem, 'error');
        }
        return await withOwnChanges(decks);
      } catch {
        notify(problem, 'error');
        return [];
      } finally {
        setBusy(false);
      }
    },
    [notify, t],
  );

  const importOffers = useCallback(
    (offers: readonly DeckOffer[]) =>
      run(() => fetchDecks(offers), t('games.tunetrace.import.offline')),
    [run, t],
  );

  /** The deck of a scanned card; null when the collection does not have it. */
  const importDeck = useCallback(
    async (id: string): Promise<Deck[] | null> => {
      let isUnknown = false;
      const decks = await run(async () => {
        const offer = (await fetchCatalogue()).find((deck) => deck.id === id);
        isUnknown = !offer;
        return offer ? fetchDecks([offer]) : { decks: [], isUnknown };
      }, t('games.tunetrace.import.offline'));
      return isUnknown ? null : decks;
    },
    [run, t],
  );

  const importFiles = useCallback(
    (files: readonly File[]) =>
      run(async () => {
        const texts = files.map(async (file) => ({
          name: file.name,
          text: decodeText(await file.arrayBuffer()),
        }));
        return { decks: parseDeckFiles(await Promise.all(texts)) };
      }, t('games.tunetrace.import.bad_files')),
    [run, t],
  );

  return { busy, importOffers, importDeck, importFiles };
}
