/**
 * Rules of Whisperword [ID: GAME-WHISPERWORD-INFO]
 */
import React from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { InfoDialog as SharedInfoDialog } from '../../../components/common/InfoDialog';

interface InfoDialogProps {
  open: boolean;
  onClose: () => void;
}

export const InfoDialog: React.FC<InfoDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const raw: unknown = t('games.whisperword.info.rules', { returnObjects: true });
  const rules = Array.isArray(raw) ? raw.filter((r): r is string => typeof r === 'string') : [];

  return (
    <SharedInfoDialog open={open} onClose={onClose} title={t('games.whisperword.info.title')}>
      {rules.map((rule) => (
        <Typography key={rule} sx={{ mb: 1.5 }}>
          {rule}
        </Typography>
      ))}
    </SharedInfoDialog>
  );
};
