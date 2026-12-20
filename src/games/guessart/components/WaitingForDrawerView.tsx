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
  onOpenShareLinks?: () => void;
  onClaimPlayer?: (playerId: string) => void;
}

export const WaitingForDrawerView: React.FC<WaitingForDrawerViewProps> = ({
  game,
  round,
  isHost = false,
  onOpenShareLinks,
  onClaimPlayer,
}) => {
  const { t } = useTranslation();
  const { drawer, guesser } = getTurnPlayers(game, round);
  const drawerName = drawer?.name || round.drawnByName || defaultPlayerName(1);
  const guesserName = guesser?.name || round.guesserName || defaultPlayerName(2);

  const isLocalGuesser = guesser ? playerAssignment.isLocal(game, guesser.id) : false;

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
          {t('guessart.waitingForDrawerTitle', {
            name: drawerName,
            defaultValue: `${drawerName} zeichnet gerade...`,
          })}
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          {isLocalGuesser
            ? t('guessart.waitingForDrawerDescLocalGuesser', {
                name: drawerName,
                defaultValue: `Sobald ${drawerName} fertig gezeichnet hat, startet hier direkt deine Raterunde!`,
              })
            : t('guessart.waitingForDrawerDescSpectator', {
                drawer: drawerName,
                guesser: guesserName,
                defaultValue: `${drawerName} zeichnet gerade für ${guesserName}. Sobald die Zeichnung fertig ist, geht es weiter.`,
              })}
        </Typography>

        <Box display="flex" justifyContent="center" my={2}>
          <CircularProgress size={36} color="primary" />
        </Box>

        <Box sx={{ mt: 2.5, textAlign: 'left', width: '100%' }}>
          <PushNotificationBanner gameId={game.id} />
        </Box>

        {isHost && (
          <Box display="flex" justifyContent="center" alignItems="center" gap={1.5} mt={3}>
            {onOpenShareLinks && (
              <Tooltip title={t('guessart.shareLinksTitle', 'Mitspieler-Links')}>
                <IconButton
                  color="primary"
                  onClick={onOpenShareLinks}
                  aria-label={t('guessart.shareLinksTitle', 'Mitspieler-Links')}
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
              <Tooltip
                title={t('guessart.drawHereInstead', {
                  name: drawerName,
                  defaultValue: `Hier als ${drawerName} zeichnen`,
                })}
              >
                <IconButton
                  color="secondary"
                  onClick={handleClaim}
                  aria-label={t('guessart.drawHereInstead', {
                    name: drawerName,
                    defaultValue: `Hier als ${drawerName} zeichnen`,
                  })}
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
