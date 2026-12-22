/**
 * New host without the running game [ID: PARTY-GAME-WAIT] (ADR-0015)
 *
 * This device hosts the room, but the game with secrets has not arrived from the old host. It keeps
 * asking; starting again ends the running game for everyone, so a second tap has to confirm it.
 */
import React, { useState } from 'react';
import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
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
    <Alert
      severity="warning"
      sx={{ mb: 2 }}
      action={
        <>
          {asking && (
            <Button color="inherit" size="small" onClick={() => setAsking(false)}>
              {t('common.cancel')}
            </Button>
          )}
          <Button
            color={asking ? 'error' : 'inherit'}
            size="small"
            onClick={() => (asking ? game.startAgain() : setAsking(true))}
          >
            {t(asking ? 'party.gameWait.confirm' : 'party.gameWait.restart')}
          </Button>
        </>
      }
    >
      {t(asking ? 'party.gameWait.confirmMessage' : 'party.gameWait.text')}
    </Alert>
  );
};
