/**
 * Host: take over the previous host's song queue [ID: COMP-MELODIQ-QUEUE-CARRY] (#1241)
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Box, DialogContentText, Typography } from '@mui/material';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useRouteActive } from '../../../context/routeActiveContext';
import { useQueueCarry } from '../hooks/useQueueCarry';

/** Missing songs named in the question; the rest is counted. */
const LISTED_SONGS = 8;

export const QueueCarryOffer: React.FC = () => {
  const { t } = useTranslation();
  // The page stays mounted while others are open; the question waits for Melodiq itself.
  const active = useRouteActive();
  const { offer, take, discard, later } = useQueueCarry();
  if (!offer) return null;
  const { matched, unmatched } = offer;
  const none = matched.length === 0;
  const listed = unmatched.slice(0, LISTED_SONGS);
  const more = unmatched.length - listed.length;

  return (
    <ConfirmDialog
      open={active}
      title={t('games.melodiq.queue_carry.title')}
      message={
        <Box>
          <DialogContentText>
            {none
              ? t('games.melodiq.queue_carry.none', { count: unmatched.length })
              : t('games.melodiq.queue_carry.message', { count: matched.length })}
          </DialogContentText>
          {unmatched.length > 0 && (
            <>
              {!none && (
                <DialogContentText sx={{ mt: 1 }}>
                  {t('games.melodiq.queue_carry.missing', { count: unmatched.length })}
                </DialogContentText>
              )}
              <Box component="ul" sx={{ my: 1, pl: 3 }}>
                {listed.map((item) => (
                  <Typography component="li" variant="body2" key={item.id}>
                    {item.song.artist} – {item.song.title}
                  </Typography>
                ))}
              </Box>
              {more > 0 && (
                <Typography variant="body2">
                  {t('games.melodiq.queue_carry.more', { count: more })}
                </Typography>
              )}
            </>
          )}
          <DialogContentText sx={{ mt: 1 }}>
            {t('games.melodiq.queue_carry.stays')}
          </DialogContentText>
        </Box>
      }
      confirmText={t(none ? 'games.melodiq.queue_carry.later' : 'games.melodiq.queue_carry.take')}
      cancelText={t('games.melodiq.queue_carry.discard')}
      onConfirm={none ? later : take}
      onCancel={discard}
      // A tap beside the dialog must not throw the queue away
      onDismiss={later}
    />
  );
};
