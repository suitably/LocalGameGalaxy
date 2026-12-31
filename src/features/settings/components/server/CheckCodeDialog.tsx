import React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';

interface CheckCodeDialogProps {
  name: string;
  code: string;
  onMatch: () => void;
  /** Removes the device. */
  onMismatch: () => void;
  /** Escape or backdrop: the pairing keeps waiting. */
  onLater: () => void;
}

/** The one confirmation of a pairing. "Does not match" is the default. */
export const CheckCodeDialog: React.FC<CheckCodeDialogProps> = ({
  name,
  code,
  onMatch,
  onMismatch,
  onLater,
}) => {
  const { t } = useTranslation();
  return (
    <Dialog open onClose={onLater} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>{t('server.library_share.check_title')}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ overflowWrap: 'anywhere' }}>
          {t('server.library_share.check_text', { name })}
        </DialogContentText>
        <Typography
          variant="h5"
          component="p"
          sx={{ mt: 2, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}
        >
          {code}
        </Typography>
      </DialogContent>
      <DialogActions sx={{ p: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onMatch} color="inherit">
          {t('server.library_share.check_match')}
        </Button>
        <Button variant="contained" onClick={onMismatch} autoFocus>
          {t('server.library_share.check_mismatch')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
