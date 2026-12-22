/**
 * New host without the running game [ID: PARTY-GAME-WAIT] (ADR-0015)
 *
 * This device hosts the room, but the game with secrets has not arrived from the old host. It keeps
 * asking; starting again ends the running game for everyone, so the player has to confirm it.
 */
import React, { useState } from 'react';
import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { waitingRoomGame } from '../../room-game';
import { usePartyRoomHealth } from '../hooks/usePartyRoomHealth';
import { GAME_WAIT_MS, waitedTooLong } from '../logic/roomHealth';

export const PartyGameWait: React.FC<{ roomId: string | null }> = ({ roomId }) => {
  const { t } = useTranslation();
  // Checks again every 2 s.
  const { now } = usePartyRoomHealth(roomId);
  const [asking, setAsking] = useState(false);
  const game = roomId ? waitingRoomGame(roomId) : null;
  if (!game || !waitedTooLong(game.since, now, GAME_WAIT_MS)) return null;
  return (
    <>
      <Alert
        severity="warning"
        sx={{ mb: 2 }}
        action={
          <Button color="inherit" size="small" onClick={() => setAsking(true)}>
            {t('party.gameWait.restart')}
          </Button>
        }
      >
        {t('party.gameWait.text')}
      </Alert>
      <ConfirmDialog
        open={asking}
        title={t('party.gameWait.confirmTitle')}
        message={t('party.gameWait.confirmMessage')}
        confirmText={t('party.gameWait.confirm')}
        confirmColor="error"
        onConfirm={() => {
          setAsking(false);
          game.startAgain();
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
};
