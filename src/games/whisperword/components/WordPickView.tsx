/**
 * The archivist chooses the secret word [ID: GAME-WHISPERWORD-WORD-PICK]
 */
import React from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SecretCard } from './SecretCard';

interface WordPickViewProps {
  archivistName: string;
  options: string[];
  onPick: (word: string) => void;
}

export const WordPickView: React.FC<WordPickViewProps> = ({ archivistName, options, onPick }) => {
  const { t } = useTranslation();
  return (
    <SecretCard
      playerName={archivistName}
      hint={t('games.whisperword.pick.public_hint', { name: archivistName })}
    >
      <Typography variant="overline" color="primary">
        {t('games.whisperword.roles.archivist')}
      </Typography>
      <Typography variant="h5">{t('games.whisperword.pick.title')}</Typography>
      <Stack spacing={1.5} sx={{ width: '100%' }}>
        {options.map((word) => (
          <Button
            key={word}
            variant="outlined"
            size="large"
            onClick={() => onPick(word)}
            sx={{ py: 1.5, fontSize: '1.2rem', textTransform: 'none' }}
          >
            {word}
          </Button>
        ))}
      </Stack>
    </SecretCard>
  );
};
