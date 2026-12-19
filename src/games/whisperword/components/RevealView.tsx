/**
 * One player reads their secret role, and the word if the role knows it [ID: GAME-WHISPERWORD-REVEAL]
 */
import React from 'react';
import { Button, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';
import { useTranslation } from 'react-i18next';
import type { Role, WhisperwordPlayer } from '../logic/types';
import { SecretCard } from './SecretCard';

interface RevealViewProps {
  player: WhisperwordPlayer;
  word: string;
  onDone: () => void;
}

const ROLE_COLOR: Record<Role, string> = {
  archivist: 'primary.main',
  forger: 'error.main',
  confidant: 'success.main',
  reader: 'text.primary',
};

export const RevealView: React.FC<RevealViewProps> = ({ player, word, onDone }) => {
  const { t } = useTranslation();
  const knowsWord = player.role === 'forger' || player.role === 'confidant';

  return (
    <SecretCard playerName={player.name}>
      <Typography variant="overline">{t('games.whisperword.reveal.you_are')}</Typography>
      <Typography variant="h4" sx={{ fontWeight: 'bold', color: ROLE_COLOR[player.role] }}>
        {t(`games.whisperword.roles.${player.role}`)}
      </Typography>
      {knowsWord && (
        <Typography variant="h5">{t('games.whisperword.reveal.word_is', { word })}</Typography>
      )}
      <Typography color="text.secondary">
        {t(`games.whisperword.reveal.goal_${player.role}`)}
      </Typography>
      <Button variant="contained" size="large" startIcon={<CheckIcon />} onClick={onDone}>
        {t('games.whisperword.reveal.hide')}
      </Button>
    </SecretCard>
  );
};
