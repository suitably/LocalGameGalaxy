import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { parseDeckFiles } from '../logic/deckFiles';
import { fetchCatalogue, fetchDecks } from '../logic/deckSource';
import { saveDecks, withCorrections } from '../logic/library';
import type { Deck, DeckOffer } from '../logic/types';

interface Loaded {
  decks: Deck[];
  failed?: DeckOffer[];
  /** Why there are no decks, when it is not the usual problem. */
  reason?: string;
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
        const { decks, failed = [], reason = problem } = await load();
        if (decks.length) {
          await saveDecks(decks);
          notify(t('games.tunetrace.import.done', { count: decks.length }), 'success');
        }
        if (failed.length) {
          const names = failed.map(({ name }) => name).join(', ');
          notify(t('games.tunetrace.import.incomplete', { names }), 'error');
        } else if (!decks.length) {
          notify(reason, 'error');
        }
        return await withCorrections(decks);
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

  /** The deck of a scanned card. */
  const importDeck = useCallback(
    (id: string) =>
      run(async () => {
        const offer = (await fetchCatalogue()).find((deck) => deck.id === id);
        return offer
          ? fetchDecks([offer])
          : { decks: [], reason: t('games.tunetrace.scan.not_offered') };
      }, t('games.tunetrace.import.offline')),
    [run, t],
  );

  const importFiles = useCallback(
    (files: readonly File[]) =>
      run(async () => {
        const texts = files.map(async (file) => ({ name: file.name, text: await file.text() }));
        return { decks: parseDeckFiles(await Promise.all(texts)) };
      }, t('games.tunetrace.import.bad_files')),
    [run, t],
  );

  return { busy, importOffers, importDeck, importFiles };
}
