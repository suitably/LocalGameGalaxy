/**
 * One player reads their secret role, and the word if the role knows it [ID: GAME-WHISPERWORD-REVEAL]
 *
 * Every role gets the same lines, sizes and colours, so a glance does not tell them apart (#1286).
 */
import React from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { WhisperwordPlayer } from '../logic/types';
import { SecretCard } from './SecretCard';

interface RevealViewProps {
  player: WhisperwordPlayer;
  word: string;
  onDone: () => void;
}

/** The longest goal text at 360 px, so the card is as tall for every role. */
const GOAL_SX = { minHeight: '6em' };

export const RevealView: React.FC<RevealViewProps> = ({ player, word, onDone }) => {
  const { t } = useTranslation();
  const knowsWord = player.role === 'forger' || player.role === 'confidant';

  return (
    <SecretCard
      playerName={player.name}
      onDone={onDone}
      confirmLabel={t('games.whisperword.reveal.hide')}
    >
      <Typography variant="overline">{t('games.whisperword.reveal.you_are')}</Typography>
      <Typography variant="h4" sx={{ fontWeight: 'bold' }}>
        {t(`games.whisperword.roles.${player.role}`)}
      </Typography>
      <Typography variant="h5">
        {knowsWord
          ? t('games.whisperword.reveal.word_is', { word })
          : t('games.whisperword.reveal.word_hidden')}
      </Typography>
      <Typography color="text.secondary" sx={GOAL_SX}>
        {t(`games.whisperword.reveal.goal_${player.role}`)}
      </Typography>
    </SecretCard>
  );
};
