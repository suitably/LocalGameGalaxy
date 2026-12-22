/**
 * New host without the running game [ID: PARTY-GAME-WAIT] (ADR-0015)
 *
 * This device hosts the room, but the game with secrets has not arrived from the old host. It keeps
 * asking; starting again ends the running game for everyone, so a second
 * button confirms it. That one is below the text, and Cancel takes the place of the first button: a
 * double tap cannot confirm.
 */
import React, { useState } from 'react';
import { Alert, Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { waitingRoomGame } from '../../room-game';
import { usePartyRoomHealth } from '../hooks/usePartyRoomHealth';
import { GAME_WAIT_MS, waitedTooLong } from '../logic/roomHealth';

export const PartyGameWait: React.FC<{ roomId: string | null }> = ({ roomId }) => {
  // Checks again every 2 s.
  const { now } = usePartyRoomHealth(roomId);
  const [asking, setAsking] = useState(false);
  const game = roomId ? waitingRoomGame(roomId) : null;
  if (!game || !waitedTooLong(game.since, now, GAME_WAIT_MS)) return null;
  return (
    <GameWaitNotice
      asking={asking}
      onToggle={() => setAsking(!asking)}
      onConfirm={game.startAgain}
    />
  );
};

export const GameWaitNotice: React.FC<{
  asking: boolean;
  onToggle: () => void;
  onConfirm: () => void;
}> = ({ asking, onToggle, onConfirm }) => {
  const { t } = useTranslation();
  return (
    <Alert
      severity="warning"
      sx={{ mb: 2 }}
      action={
        <Button color="inherit" size="small" onClick={onToggle}>
          {t(asking ? 'common.cancel' : 'party.gameWait.restart')}
        </Button>
      }
    >
      {t(asking ? 'party.gameWait.confirmMessage' : 'party.gameWait.text')}
      {asking && (
        <Box mt={1}>
          <Button color="error" variant="contained" size="small" onClick={onConfirm}>
            {t('party.gameWait.confirm')}
          </Button>
        </Box>
      )}
    </Alert>
  );
};
