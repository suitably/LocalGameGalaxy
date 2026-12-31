/**
 * Loads card decks from the online collection, or from files [ID: GAME-TUNETRACE-LOAD]
 */
import React, { useRef, useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, Link, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { ErrorState } from '../../../components/common/ErrorState';
import { LoadingState } from '../../../components/common/LoadingState';
import { privacyNoticePath } from '../../../features/settings/privacyNotice';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { useDeckImport } from '../hooks/useDeckImport';
import { suggestedDecks } from '../logic/deckChoice';
import { DECK_SOURCE_URL, fetchCatalogue } from '../logic/deckSource';
import type { Deck, DeckOffer } from '../logic/types';
import { DeckChoiceList } from './DeckChoiceList';

const NO_OFFERS: DeckOffer[] = [];

interface LoadDecksDialogProps {
  decks: readonly Deck[];
  onClose: () => void;
}

/** Render it only while open: opening it is what asks GitHub for the list. */
export const LoadDecksDialog: React.FC<LoadDecksDialogProps> = ({ decks, onClose }) => {
  const { t, i18n } = useTranslation();
  const isPhone = useIsPhone();
  const { data: offers, error, loading, reload } = useAsyncResource(fetchCatalogue, NO_OFFERS);
  const { busy, importOffers, importFiles } = useDeckImport();
  const [ticked, setTicked] = useState<Set<string> | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const ownRegion = i18n.language.slice(0, 2).toLowerCase();
  const present = new Set(decks.filter((deck) => !deck.isOwn).map((deck) => deck.id));
  const chosen = ticked ?? suggestedDecks(offers, ownRegion, present);

  const finish = async (importing: Promise<Deck[]>) => {
    if ((await importing).length) onClose();
  };

  const renderList = () => {
    if (loading) return <LoadingState />;
    if (error) {
      return (
        <ErrorState message={t('games.tunetrace.import.offline')} onRetry={() => void reload()} />
      );
    }
    return (
      <DeckChoiceList
        offers={offers}
        ownRegion={ownRegion}
        present={present}
        chosen={chosen}
        onChange={setTicked}
      />
    );
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={isPhone}>
      <DialogTitleBar title={t('games.tunetrace.load.title')} onClose={onClose} />
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('games.tunetrace.load.hint')} {t('games.tunetrace.load.privacy')}{' '}
          <Link
            href={privacyNoticePath(i18n.resolvedLanguage ?? i18n.language)}
            target="_blank"
            rel="noopener"
          >
            {t('games.tunetrace.load.privacy_link')}
          </Link>
        </Typography>
        {renderList()}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 3 }}>
          {t('games.tunetrace.load.source')}{' '}
          <Link href={DECK_SOURCE_URL} target="_blank" rel="noopener noreferrer">
            songseeker-hitster-playlists
          </Link>
        </Typography>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept=".csv,.json,text/csv,application/json"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) void finish(importFiles(files));
          }}
        />
        <Button size="small" disabled={busy} sx={{ mt: 1 }} onClick={() => input.current?.click()}>
          {t('games.tunetrace.load.from_files')}
        </Button>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button
          variant="contained"
          size="large"
          fullWidth
          disabled={!chosen.size}
          loading={busy}
          onClick={() => void finish(importOffers(offers.filter(({ id }) => chosen.has(id))))}
        >
          {t('games.tunetrace.load.button', { count: chosen.size })}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
