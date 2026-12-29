import React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useTranslation } from 'react-i18next';

export interface ConfirmDialogProps {
  open: boolean;
  title?: string;
  message: string | React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  confirmColor?: 'primary' | 'secondary' | 'error' | 'warning' | 'info' | 'success';
  onConfirm: () => void;
  onCancel: () => void;
  /** Back button, Escape or backdrop; falls back to `onCancel`. */
  onDismiss?: () => void;
}

/** The Enter that opened the question may still be held: its repeats must not answer it (#2203). */
const ignoreHeldEnter = (event: React.KeyboardEvent) => {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
};

/** A question before an action. With `confirmColor="error"` (deleting, ending) Cancel has the focus. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmText,
  cancelText,
  confirmColor = 'primary',
  onConfirm,
  onCancel,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const destructive = confirmColor === 'error';

  return (
    <Dialog open={open} onClose={onDismiss ?? onCancel} maxWidth="xs" fullWidth>
      {title && <DialogTitle sx={{ fontWeight: 700 }}>{title}</DialogTitle>}
      <DialogContent>
        {typeof message === 'string' ? (
          <DialogContentText sx={{ overflowWrap: 'anywhere' }}>{message}</DialogContentText>
        ) : (
          message
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2 }} onKeyDown={ignoreHeldEnter}>
        <Button onClick={onCancel} color="inherit" autoFocus={destructive}>
          {cancelText || t('common.cancel')}
        </Button>
        <Button
          onClick={onConfirm}
          variant="contained"
          color={confirmColor}
          autoFocus={!destructive}
          sx={{ fontWeight: 700 }}
        >
          {confirmText || t('common.confirm')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
