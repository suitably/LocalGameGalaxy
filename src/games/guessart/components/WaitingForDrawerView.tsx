import { defaultPlayerName } from '../../../lib/defaultPlayerName';
import React from 'react';
import { Box, CircularProgress, IconButton, Paper, Tooltip, Typography } from '@mui/material';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import TransferWithinAStationRoundedIcon from '@mui/icons-material/TransferWithinAStationRounded';
import { useTranslation } from 'react-i18next';
import type { GuessArtGameRecord, GuessArtRound } from '../logic/types';
import { playerAssignment } from '../logic/playerAssignment';
import { getTurnPlayers } from '../logic/turnUtils';
import { PushNotificationBanner } from '../../../components/push/PushNotificationBanner';

interface WaitingForDrawerViewProps {
  game: GuessArtGameRecord;
  round: GuessArtRound;
  isHost?: boolean;
  /**
   * Live in a party room: this device's player. The page is open and the turn comes by itself,
   * so nobody is asked about notifications; those are for games over days.
   */
  roomPlayerId?: string;
  onOpenShareLinks?: () => void;
  onClaimPlayer?: (playerId: string) => void;
}

export const WaitingForDrawerView: React.FC<WaitingForDrawerViewProps> = ({
  game,
  round,
  isHost = false,
  roomPlayerId,
  onOpenShareLinks,
  onClaimPlayer,
}) => {
  const { t } = useTranslation();
  const { drawer, guesser } = getTurnPlayers(game, round);
  const drawerName = drawer?.name || round.drawnByName || defaultPlayerName(1);
  const guesserName = guesser?.name || round.guesserName || defaultPlayerName(2);

  const isLocalGuesser =
    guesser !== undefined &&
    (roomPlayerId ? guesser.id === roomPlayerId : playerAssignment.isLocal(game, guesser.id));

  const handleClaim = () => {
    playerAssignment.claimTurnTemporary(game.id, round.drawnById);
    if (onClaimPlayer) {
      onClaimPlayer(round.drawnById);
    }
  };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        p: { xs: 2, sm: 3 },
      }}
    >
      <Paper
        elevation={0}
        sx={{
          p: { xs: 3, sm: 4 },
          borderRadius: 3,
          maxWidth: 480,
          width: '100%',
          textAlign: 'center',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box
          sx={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            bgcolor: 'primary.light',
            color: 'primary.contrastText',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            mx: 'auto',
            mb: 2.5,
            boxShadow: 0,
          }}
        >
          <BrushRoundedIcon sx={{ fontSize: 38 }} />
        </Box>

        <Typography variant="h5" fontWeight={800} gutterBottom>
          {round.status === 'selecting'
            ? t('guessart.spectatorChoosing', { name: drawerName })
            : t('guessart.spectatorDrawing', { name: drawerName })}
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          {isLocalGuesser
            ? t('guessart.waitingForDrawerDescLocalGuesser', { name: drawerName })
            : t('guessart.waitingForDrawerDescSpectator', { guesser: guesserName })}
        </Typography>

        <Box display="flex" justifyContent="center" my={2}>
          <CircularProgress size={36} color="primary" />
        </Box>

        {!roomPlayerId && (
          <Box sx={{ mt: 2.5, textAlign: 'left', width: '100%' }}>
            <PushNotificationBanner gameId={game.id} />
          </Box>
        )}

        {isHost && (
          <Box display="flex" justifyContent="center" alignItems="center" gap={1.5} mt={3}>
            {onOpenShareLinks && (
              <Tooltip title={t('guessart.shareLinksTitle')}>
                <IconButton
                  color="primary"
                  onClick={onOpenShareLinks}
                  aria-label={t('guessart.shareLinksTitle')}
                  sx={{
                    bgcolor: 'action.hover',
                    border: '1px solid',
                    borderColor: 'divider',
                    p: 1.2,
                  }}
                >
                  <ShareRoundedIcon />
                </IconButton>
              </Tooltip>
            )}

            {onClaimPlayer && (
              <Tooltip title={t('guessart.drawHereInstead', { name: drawerName })}>
                <IconButton
                  color="primary"
                  onClick={handleClaim}
                  aria-label={t('guessart.drawHereInstead', { name: drawerName })}
                  sx={{
                    bgcolor: 'action.hover',
                    border: '1px solid',
                    borderColor: 'divider',
                    p: 1.2,
                  }}
                >
                  <TransferWithinAStationRoundedIcon />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        )}
      </Paper>
    </Box>
  );
};
