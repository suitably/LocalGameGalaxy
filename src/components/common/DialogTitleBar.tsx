import type { ReactNode } from 'react';
import { Box, DialogTitle, IconButton, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { useTranslation } from 'react-i18next';

interface DialogTitleBarProps {
  title: ReactNode;
  onClose: () => void;
  /** Leading icon, e.g. `<InfoIcon color="primary" />`. */
  icon?: ReactNode;
  subtitle?: ReactNode;
  /** Accessible label of the close button; defaults to `common.close`. */
  closeLabel?: string;
  /** Merged onto the underlying `DialogTitle`. */
  sx?: SxProps<Theme>;
}

/**
 * Dialog header with optional icon, title, subtitle and a close button.
 * Keeps `DialogTitle` semantics (heading, `aria-labelledby` of the dialog).
 */
export function DialogTitleBar({
  title,
  onClose,
  icon,
  subtitle,
  closeLabel,
  sx,
}: DialogTitleBarProps) {
  const { t } = useTranslation();
  return (
    <DialogTitle
      sx={[
        { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 0 }}>
        {icon}
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="span" fontWeight={700} sx={{ display: 'block' }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography
              variant="caption"
              component="span"
              color="text.secondary"
              sx={{ display: 'block' }}
            >
              {subtitle}
            </Typography>
          ) : null}
        </Box>
      </Box>
      <IconButton size="small" onClick={onClose} aria-label={closeLabel ?? t('common.close')}>
        <CloseRoundedIcon fontSize="small" />
      </IconButton>
    </DialogTitle>
  );
}
