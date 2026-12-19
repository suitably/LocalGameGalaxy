import type { ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogContent, useMediaQuery } from '@mui/material';
import type { Breakpoint, Theme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from './DialogTitleBar';

interface InfoDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Leading icon in the title bar, e.g. `<InfoIcon color="primary" />`. */
  icon?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Text of the footer button; defaults to `common.close`. */
  closeLabel?: string;
  maxWidth?: Breakpoint;
  /** Use the full screen on phones (below `sm`); for long rule texts. */
  fullScreenOnPhone?: boolean;
}

/**
 * Read-only rules / help / info dialog: title bar with close X, scrollable
 * content and a single close button in the footer.
 */
export function InfoDialog({
  open,
  onClose,
  title,
  icon,
  subtitle,
  children,
  closeLabel,
  maxWidth = 'sm',
  fullScreenOnPhone = false,
}: InfoDialogProps) {
  const { t } = useTranslation();
  const isPhone = useMediaQuery((theme: Theme) => theme.breakpoints.down('sm'));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={maxWidth}
      fullWidth
      fullScreen={fullScreenOnPhone && isPhone}
    >
      <DialogTitleBar title={title} icon={icon} subtitle={subtitle} onClose={onClose} />
      <DialogContent dividers>{children}</DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{closeLabel ?? t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
}
