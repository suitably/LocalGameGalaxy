/**
 * Host: offer the own library to a guest and watch the offer [ID: COMP-PARTY-LIBRARY-OFFER-CARD]
 *
 * Shown while the own server can share and a guest has a host of their own, or a share is open.
 */
import React, { useEffect, useState } from 'react';
import { Box, Button, Card, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { libraryShareApi } from '../../../lib/companion/libraryShareApi';
import {
  standbyHosts,
  useLibraryOffer,
  useOwnShare,
  type PartyRoomState,
} from '../../../modules/party';
import { PartyLibraryOfferButtons } from './PartyLibraryOfferButtons';

export const PartyLibraryOfferCard: React.FC<{ room: PartyRoomState }> = ({ room }) => {
  const { t } = useTranslation();
  const { sent, withdraw } = useLibraryOffer(room.roomId);
  const { share, reload } = useOwnShare(true);
  const [error, setError] = useState('');
  const sentState = sent?.state;
  useEffect(() => {
    void reload();
  }, [sentState, reload]);

  const guests = standbyHosts(room);
  // A share left open by an earlier page or by Settings can be closed here too.
  const openElsewhere = !sent && share?.active === true;
  if (!share || (guests.length === 0 && !sent && !openElsewhere)) return null;

  const name = room.players.find((p) => p.id === sent?.guestId)?.name ?? '';
  const live = sent && sent.state !== 'ended' && sent.state !== 'declined';
  const stop = async () => {
    setError('');
    try {
      if (sent) await withdraw();
      else await libraryShareApi.closeShare();
      await reload();
    } catch (e: unknown) {
      setError(companionErrorText(t, e));
    }
  };

  return (
    <Card
      variant="outlined"
      sx={{
        px: 2,
        py: 1.5,
        mb: 2,
        borderRadius: 3,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
      }}
    >
      <PartyLibraryOfferButtons
        roomId={room.roomId}
        guests={guests}
        onOffered={() => void reload()}
      />
      {(sent || openElsewhere) && (
        <Box display="flex" flexWrap="wrap" alignItems="center" gap={1}>
          <Typography role="status" variant="body2" color="text.secondary" flex={1} minWidth={200}>
            {sent
              ? t(`party.libraryOffer.state.${sent.state}`, { name })
              : t('party.libraryOffer.openElsewhere')}
          </Typography>
          {(live || openElsewhere) && (
            <Button size="small" color="error" onClick={() => void stop()}>
              {t('server.library_share.give_stop')}
            </Button>
          )}
        </Box>
      )}
      {error && (
        <Typography role="alert" variant="caption" color="error">
          {error}
        </Typography>
      )}
    </Card>
  );
};
