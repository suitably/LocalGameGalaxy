import React, { useState } from 'react';
import {
  alpha,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from '@mui/material';
import PhonelinkRingRoundedIcon from '@mui/icons-material/PhonelinkRingRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import TransferWithinAStationRoundedIcon from '@mui/icons-material/TransferWithinAStationRounded';
import { useTranslation } from 'react-i18next';
import type { StoryGameRecord } from '../types';

interface WaitingForStoryTurnViewProps {
  game: StoryGameRecord;
  roomId?: string;
  onClaimPlayer: (playerId: string) => void;
  onShareTurn?: () => void;
  onOpenShare?: () => void;
  /** Left out while nobody may read the story so far (blind mode). */
  onOpenReader?: () => void;
}

export const WaitingForStoryTurnView: React.FC<WaitingForStoryTurnViewProps> = ({
  game,
  roomId,
  onClaimPlayer,
  onShareTurn,
  onOpenShare,
  onOpenReader,
}) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const activePlayer = game.players[game.currentPlayerIndex] || {
    id: '',
    name: t('storyteller.defaultPlayer'),
  };

  const handleCopyOrOpenShare = () => {
    if (onOpenShare) {
      onOpenShare();
    } else if (onShareTurn) {
      onShareTurn();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Box
      display="flex"
      flexDirection="column"
      alignItems="center"
      height="100%"
      minHeight={0}
      overflow="auto"
      p={2}
    >
      <Card
        variant="outlined"
        sx={{
          maxWidth: 440,
          width: '100%',
          my: 'auto', // centred, but never above the top when it is taller than the screen
          flexShrink: 0,
          bgcolor: (theme) => alpha(theme.palette.background.default, 0.7),
          borderColor: (theme) => alpha(theme.palette.text.primary, 0.1),
          borderRadius: 3,
          textAlign: 'center',
          p: { xs: 2, sm: 3 },
        }}
      >
        <CardContent
          sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}
        >
          <Box sx={{ position: 'relative', display: 'inline-flex' }}>
            <CircularProgress size={64} thickness={3} sx={{ color: 'secondary.main' }} />
            <Box
              sx={{
                top: 0,
                left: 0,
                bottom: 0,
                right: 0,
                position: 'absolute',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <PhonelinkRingRoundedIcon sx={{ color: 'secondary.main', fontSize: 28 }} />
            </Box>
          </Box>

          <Box>
            {roomId && (
              <Box mb={1}>
                <Chip
                  label={`${t('party.room')}: ${roomId}`}
                  color="primary"
                  sx={{ fontWeight: 'bold', fontSize: '0.875rem' }}
                />
              </Box>
            )}
            <Typography variant="h6" fontWeight={700} sx={{ color: 'text.primary' }}>
              {t('storyteller.waitingTitle', { name: activePlayer.name })}
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
              {t('storyteller.waitingSubtitle', { name: activePlayer.name })}
            </Typography>
          </Box>

          <Stack spacing={1.5} width="100%" sx={{ mt: 1 }}>
            {onClaimPlayer && (
              <Button
                variant="contained"
                fullWidth
                color="primary"
                size="large"
                startIcon={<TransferWithinAStationRoundedIcon />}
                onClick={() => onClaimPlayer(activePlayer.id)}
                sx={{ fontWeight: 800, py: 1.2 }}
              >
                {t('storyteller.playHereInstead', { name: activePlayer.name })}
              </Button>
            )}

            {(onShareTurn || onOpenShare) && (
              <Button
                variant="outlined"
                fullWidth
                color="inherit"
                startIcon={copied ? <CheckRoundedIcon /> : <ShareRoundedIcon />}
                onClick={handleCopyOrOpenShare}
                sx={{
                  borderColor: (theme) => alpha(theme.palette.text.primary, 0.2),
                  fontWeight: 600,
                }}
              >
                {copied ? t('common.linkCopied') : t('storyteller.shareTurnLink')}
              </Button>
            )}

            {onOpenReader && (
              <Button
                variant="text"
                fullWidth
                color="inherit"
                startIcon={<MenuBookRoundedIcon />}
                onClick={onOpenReader}
                sx={{ color: 'text.secondary' }}
              >
                {t('storyteller.readStorySoFar')}
              </Button>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
};
