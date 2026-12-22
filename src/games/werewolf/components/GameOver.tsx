import React from 'react';
import { Box, Typography, Button, Paper } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { RoleIcon } from './RoleIcon';
import { GameOverBanner } from '../../../components/games/GameOverBanner';
import type { GameState } from '../logic/types';

interface GameOverProps {
  winner: NonNullable<GameState['winner']>;
  /** Without it there is no play-again button (room guests). */
  onPlayAgain?: () => void;
  children?: React.ReactNode;
}

export const GameOver: React.FC<GameOverProps> = ({ winner, onPlayAgain, children }) => {
  const { t } = useTranslation();

  const getWinnerInfo = () => {
    switch (winner) {
      case 'WEREWOLVES':
        return {
          color: 'error.main',
          bgColor: 'error.dark',
          icon: 'WEREWOLVES',
          label: t('games.werewolf.roles.WEREWOLF'),
        };
      case 'VILLAGERS':
        return {
          color: 'success.main',
          bgColor: 'success.dark',
          icon: 'VILLAGERS',
          label: t('games.werewolf.roles.VILLAGER'),
        };
      case 'WHITE_WEREWOLF':
        return {
          color: 'grey.500',
          bgColor: 'grey.700',
          icon: 'WHITE_WEREWOLF',
          label: t('games.werewolf.roles.WHITE_WEREWOLF'),
        };
      case 'LOVERS':
        return {
          color: 'secondary.main',
          bgColor: 'secondary.dark',
          icon: 'LOVERS',
          label: t('games.werewolf.ui.lovers.label'),
        };
      case 'NOBODY':
        return {
          color: 'text.secondary',
          bgColor: 'grey.700',
          icon: 'NOBODY',
          label: t('games.werewolf.winner_nobody'),
        };
      case 'ANGEL':
        return {
          color: 'info.main',
          bgColor: 'info.dark',
          icon: 'ANGEL',
          label: t('games.werewolf.roles.ANGEL'),
        };
      case 'RIPPER':
        return {
          color: 'error.main',
          bgColor: 'error.dark',
          icon: 'RIPPER',
          label: t('games.werewolf.roles.RIPPER'),
        };
      case 'SURVIVOR':
        return {
          color: 'warning.main',
          bgColor: 'warning.dark',
          icon: 'SURVIVOR',
          label: t('games.werewolf.roles.SURVIVOR'),
        };
      case 'PYROMANIAC':
        return {
          color: 'error.main',
          bgColor: 'error.dark',
          icon: 'PYROMANIAC',
          label: t('games.werewolf.roles.PYROMANIAC'),
        };
      case 'EASTER_BUNNY':
        return {
          color: 'orange.main',
          bgColor: 'orange.dark',
          icon: 'EASTER_BUNNY',
          label: t('games.werewolf.roles.EASTER_BUNNY'),
        };
      default:
        return { color: 'primary.main', bgColor: 'primary.dark', icon: 'WINNER', label: winner };
    }
  };

  const info = getWinnerInfo();

  return (
    <Box maxWidth="sm" mx="auto" textAlign="center" mt={4}>
      <GameOverBanner
        trophy={{ size: 80, color: info.color, gap: 2 }}
        title={t('games.werewolf.game_over')}
        titleProps={{ variant: 'h3', gutterBottom: true, sx: { color: info.color } }}
      >
        <Paper
          sx={{
            p: 4,
            mb: 3,
            bgcolor: info.bgColor,
            color: 'common.white',
          }}
        >
          <Typography variant="h4" gutterBottom>
            <RoleIcon icon={info.icon} fontSize={48} />
          </Typography>
          <Typography variant="h5">
            {t('games.werewolf.winner_label', { winner: info.label })}
          </Typography>
        </Paper>

        {children}

        {onPlayAgain && (
          <Button variant="contained" size="large" fullWidth onClick={onPlayAgain} sx={{ mt: 2 }}>
            {t('games.werewolf.play_again')}
          </Button>
        )}
      </GameOverBanner>
    </Box>
  );
};
