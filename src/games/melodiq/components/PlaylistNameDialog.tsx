import React from 'react';
import {
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { normalizePlaylistName } from '../logic/playlistName';

interface PlaylistNameDialogProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  name: string;
  onNameChange: (name: string) => void;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

/** Single text-field dialog used to create or rename a playlist. */
export const PlaylistNameDialog: React.FC<PlaylistNameDialogProps> = ({
  open,
  title,
  confirmLabel,
  name,
  onNameChange,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const canConfirm = normalizePlaylistName(name) !== null;
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          margin="dense"
          label={t('melodiq.playlist_name')}
          type="text"
          fullWidth
          variant="outlined"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={(e) => {
            // e.repeat: a held Enter must not confirm twice while a slow save is running
            if (e.key !== 'Enter' || e.repeat || e.nativeEvent.isComposing || !canConfirm) return;
            e.preventDefault();
            void onConfirm();
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={onConfirm} variant="contained" disabled={!canConfirm}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
