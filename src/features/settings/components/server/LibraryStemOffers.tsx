import React, { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import type { PullRequest, StemOffer } from '../../../../lib/companion/libraryShareApi';
import { formatBytes } from '../../../../lib/companion/libraryShareLogic';
import { splitStemOffers, stemOfferName } from '../../../../lib/companion/stemOfferLogic';
import { StemOfferList } from './StemOfferList';
import type { LibraryPullState } from './useLibraryPull';
import { useStemOffers } from './useStemOffers';

interface LibraryStemOffersProps {
  pull: LibraryPullState;
  /** Starts the fetch (the card asks for the copyright note first). */
  onStart: (requests: PullRequest[]) => void;
}

/** "Separated versions of songs you have": nothing is fetched until a button is pressed. */
export const LibraryStemOffers: React.FC<LibraryStemOffersProps> = ({ pull, onStart }) => {
  const { t, i18n } = useTranslation();
  const running = pull.status?.running === true;
  const state = useStemOffers(running);
  const [asked, setAsked] = useState<StemOffer | null>(null);
  if (!state || (!state.checking && state.offers.length === 0 && state.failed === 0)) return null;

  const { same, different, sameBytes } = splitStemOffers(state.offers);
  const jobs = new Map((pull.status?.items ?? []).filter((i) => !i.lyrics).map((i) => [i.id, i]));
  const disabled = running || pull.busy;
  const request = (offer: StemOffer, stems: 'add' | 'replace'): PullRequest => ({
    kind: 'song',
    id: offer.id,
    stems,
  });

  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="subtitle1" fontWeight={700}>
        {t('server.library_share.stems.title', { count: state.offers.length })}
      </Typography>
      {state.checking && (
        <Typography variant="body2" color="text.secondary" role="status">
          {t('server.library_share.stems.checking', {
            checked: state.checked,
            total: state.total,
          })}
        </Typography>
      )}
      {state.failed > 0 && (
        <Typography variant="body2" color="warning.main">
          {t('server.library_share.stems.failed', { count: state.failed })}
        </Typography>
      )}

      {same.length > 0 && (
        <>
          <Typography variant="body2" color="text.secondary">
            {t('server.library_share.stems.same')}
          </Typography>
          <StemOfferList
            offers={same}
            jobs={jobs}
            disabled={disabled}
            action={t('server.library_share.stems.add')}
            actionLabel={(name) => t('server.library_share.stems.add_label', { name })}
            onPick={(offer) => onStart([request(offer, 'add')])}
          />
          <Button
            variant="contained"
            disabled={disabled}
            onClick={() => onStart(same.map((offer) => request(offer, 'add')))}
          >
            {t('server.library_share.stems.add_all', {
              count: same.length,
              size: formatBytes(sameBytes, i18n.language),
            })}
          </Button>
        </>
      )}

      {different.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="subtitle2">{t('server.library_share.stems.different')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('server.library_share.stems.different_desc')}
          </Typography>
          <StemOfferList
            offers={different}
            jobs={jobs}
            disabled={disabled}
            action={t('server.library_share.stems.take')}
            actionLabel={(name) => t('server.library_share.stems.take_label', { name })}
            onPick={setAsked}
          />
        </Box>
      )}

      <ConfirmDialog
        open={asked !== null}
        title={t('server.library_share.stems.take_title')}
        message={t('server.library_share.stems.take_text', {
          name: asked ? stemOfferName(asked) : '',
        })}
        confirmText={t('server.library_share.stems.take')}
        confirmColor="error"
        onConfirm={() => {
          if (asked) onStart([request(asked, 'replace')]);
          setAsked(null);
        }}
        onCancel={() => setAsked(null)}
      />
    </Box>
  );
};
