/**
 * Rules of Whisperword [ID: GAME-WHISPERWORD-INFO]
 */
import React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';

interface InfoDialogProps {
  open: boolean;
  onClose: () => void;
}

export const InfoDialog: React.FC<InfoDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const raw: unknown = t('games.whisperword.info.rules', { returnObjects: true });
  const rules = Array.isArray(raw) ? raw.filter((r): r is string => typeof r === 'string') : [];

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('games.whisperword.info.title')}</DialogTitle>
      <DialogContent dividers>
        {rules.map((rule) => (
          <Typography key={rule} sx={{ mb: 1.5 }}>
            {rule}
          </Typography>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} variant="contained">
          {t('common.close')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
