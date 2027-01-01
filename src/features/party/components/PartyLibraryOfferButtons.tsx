/**
 * Host: "Share my library with <name>" for every guest with a host of their own
 * [ID: COMP-PARTY-LIBRARY-OFFER-BUTTONS]
 *
 * A guest without a library server or without a device key gets one line that says why instead. A
 * share that a device has joined is only ended after the host says so.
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
  /** The guest to offer to, once the host agrees to end the share `device` has joined. */
  const [asked, setAsked] = useState<{ guestId: string; device: string } | null>(null);

  const share = async (guestId: string, endJoined = false) => {
    setBusy(true);
    setError('');
    try {
      const running = await offer(guestId, endJoined);
      if (running) setAsked({ guestId, device: running.joined });
      else onOffered?.();
    } catch (e: unknown) {
      setError(companionErrorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box display="flex" flexWrap="wrap" alignItems="center" gap={1}>
      {guests.map((guest) =>
        guest.hostLibrary && canSealFor(guest.id) ? (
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
            {t(guest.hostLibrary ? 'party.libraryOffer.noKey' : 'party.libraryOffer.noLibrary', {
              name: guest.name,
            })}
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
      <ConfirmDialog
        open={asked !== null}
        title={t('party.libraryOffer.endTitle', { device: asked?.device })}
        message={t('party.libraryOffer.endText', { device: asked?.device })}
        confirmText={t('party.libraryOffer.endConfirm')}
        cancelText={t('party.libraryOffer.endKeep')}
        // Destructive: "keep" has the focus.
        confirmColor="error"
        onConfirm={() => {
          if (asked) void share(asked.guestId, true);
          setAsked(null);
        }}
        onCancel={() => setAsked(null)}
      />
    </Box>
  );
};
