/**
 * Host: "Share my library with <name>" for every guest with a host of their own
 * [ID: COMP-PARTY-LIBRARY-OFFER-BUTTONS]
 *
 * A guest whose device has no key gets one line that says why instead of the action.
 */
import React, { useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import LibraryMusicRoundedIcon from '@mui/icons-material/LibraryMusicRounded';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useCopyrightNote } from '../../../hooks/useCopyrightNote';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { useLibraryOffer, type PartyPlayer } from '../../../modules/party';

interface Props {
  roomId: string;
  guests: PartyPlayer[];
  /** After an offer was made. */
  onOffered?: () => void;
}

export const PartyLibraryOfferButtons: React.FC<Props> = ({ roomId, guests, onOffered }) => {
  const { t } = useTranslation();
  const { offer, canSealFor } = useLibraryOffer(roomId);
  const note = useCopyrightNote();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const share = async (guestId: string) => {
    setBusy(true);
    setError('');
    try {
      await offer(guestId);
      onOffered?.();
    } catch (e: unknown) {
      setError(companionErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box display="flex" flexWrap="wrap" alignItems="center" gap={1}>
      {guests.map((guest) =>
        canSealFor(guest.id) ? (
          <Button
            key={guest.id}
            size="small"
            variant="outlined"
            startIcon={<LibraryMusicRoundedIcon />}
            disabled={busy}
            onClick={() => note.guard(() => void share(guest.id))}
          >
            {t('party.libraryOffer.share', { name: guest.name })}
          </Button>
        ) : (
          <Typography key={guest.id} variant="caption" color="text.secondary" width="100%">
            {t('party.libraryOffer.noKey', { name: guest.name })}
          </Typography>
        ),
      )}
      {error && (
        <Typography role="alert" variant="caption" color="error" width="100%">
          {error}
        </Typography>
      )}
      <ConfirmDialog
        open={note.open}
        title={t('server.library_share.note_title')}
        message={t('server.library_share.note_text')}
        confirmText={t('server.library_share.note_confirm')}
        cancelText={t('common.cancel')}
        onConfirm={note.confirm}
        onCancel={note.cancel}
      />
    </Box>
  );
};
