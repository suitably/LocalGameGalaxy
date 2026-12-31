import React from 'react';
import { Box, Typography, Button, Paper } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { RoleIcon } from './RoleIcon';
import { GameOverBanner } from '../../../components/games/GameOverBanner';
import { roleLabel } from '../logic/roleLabel';
import type { GameState, RoleDefinition } from '../logic/types';

type Winner = NonNullable<GameState['winner']>;

interface WinnerStyle {
  /** Translation key of the sentence; without it a single role won and is named in it. */
  text?: string;
  /** Trophy and title, on the page. */
  color: string;
  card: string;
  /** Text and icon on the card. */
  onCard: string;
}

/** A status colour as card with its own on-colour text (DESIGN.md §2.2). */
const filled = (role: 'error' | 'success' | 'warning' | 'secondary' | 'info') => ({
  color: `${role}.main`,
  card: `${role}.main`,
  onCard: `${role}.contrastText`,
});
const neutral = { color: 'text.secondary', card: 'background.paper', onCard: 'text.primary' };

const WINNERS: Record<Winner, WinnerStyle> = {
  WEREWOLVES: { ...filled('error'), text: 'games.werewolf.wins.werewolves' },
  VILLAGERS: { ...filled('success'), text: 'games.werewolf.wins.village' },
  WHITE_WEREWOLF: neutral,
  LOVERS: { ...filled('secondary'), text: 'games.werewolf.wins.lovers' },
  NOBODY: { ...neutral, text: 'games.werewolf.wins.nobody' },
  ANGEL: filled('info'),
  RIPPER: filled('error'),
  SURVIVOR: filled('warning'),
  PYROMANIAC: filled('error'),
  EASTER_BUNNY: {
    // The piece colour is too pale for a title on paper; the card carries it.
    color: 'text.primary',
    card: 'piece.orange',
    onCard: 'piece.contrastText',
  },
};

interface GameOverProps {
  winner: Winner;
  /** What was changed in the role editor; the room game has none. */
  customRoles?: RoleDefinition[];
  /** Without it there is no play-again button (room guests). */
  onPlayAgain?: () => void;
  children?: React.ReactNode;
}

export const GameOver: React.FC<GameOverProps> = ({
  winner,
  customRoles = [],
  onPlayAgain,
  children,
}) => {
  const { t } = useTranslation();

  const { text, color, card, onCard } = WINNERS[winner];
  const sentence = text
    ? t(text)
    : t('games.werewolf.wins.role', { role: roleLabel(winner, customRoles, t).name });

  return (
    <Box maxWidth="sm" mx="auto" textAlign="center" mt={4}>
      <GameOverBanner
        trophy={{ size: 80, color, gap: 2 }}
        title={t('games.werewolf.game_over')}
        titleProps={{ variant: 'h3', gutterBottom: true, sx: { color } }}
      >
        <Paper
          sx={{
            p: 4,
            mb: 3,
            bgcolor: card,
            color: onCard,
          }}
        >
          <Typography variant="h4" gutterBottom>
            <RoleIcon icon={winner} fontSize={48} />
          </Typography>
          <Typography variant="h5">{sentence}</Typography>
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
