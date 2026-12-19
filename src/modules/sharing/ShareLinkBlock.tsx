/**
 * QR code, link and copy control for a URL [ID: COMP-SHARE-LINK-BLOCK]
 *
 * `QrCodeBox` is the QR on a white quiet zone (scans in dark mode); `CopyLinkButton` is the
 * copy button with "copied" feedback; `ShareLinkBlock` stacks QR, optional children and one copy control.
 * Import via the sub-entry `modules/sharing/ShareLinkBlock` (the sharing barrel loads the QR dialogs).
 */
import React from 'react';
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  Paper,
  TextField,
  Tooltip,
  type ButtonProps,
  type SxProps,
  type Theme,
} from '@mui/material';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';

export interface QrCodeBoxProps {
  value: string;
  size?: number;
  /** Theme spacing units around the code (quiet zone). */
  padding?: number;
  /** Accessible name; defaults to the translated "QR code". */
  label?: string;
  sx?: SxProps<Theme>;
}

/** QR code on a white background with a quiet zone. */
export const QrCodeBox: React.FC<QrCodeBoxProps> = ({
  value,
  size = 180,
  padding = 2,
  label,
  sx,
}) => {
  const { t } = useTranslation();
  return (
    <Paper
      role="img"
      aria-label={label ?? t('common.qrCode', 'QR code')}
      sx={{ p: padding, bgcolor: 'common.white', borderRadius: 2, lineHeight: 0, ...sx }}
    >
      <QRCodeSVG
        value={value}
        size={size}
        aria-hidden="true"
        style={{ maxWidth: '100%', height: 'auto' }}
      />
    </Paper>
  );
};

/** Copy state: own hook by default, or controlled by the caller (`copied` + `onCopy`). */
function useLinkCopy(url: string, copied?: boolean, onCopy?: () => void) {
  const own = useCopyToClipboard();
  return {
    copied: copied ?? own.copied,
    copy: onCopy ?? (() => void own.copy(url)),
  };
}

export interface CopyLinkButtonProps extends Omit<
  ButtonProps,
  'onClick' | 'startIcon' | 'children' | 'color'
> {
  url: string;
  /** Controlled feedback state (e.g. merged with a share fallback); default: own state. */
  copied?: boolean;
  /** Replaces the default copy-to-clipboard action. */
  onCopy?: () => void;
  copyLabel?: string;
  copiedLabel?: string;
}

export const CopyLinkButton: React.FC<CopyLinkButtonProps> = ({
  url,
  copied: copiedProp,
  onCopy,
  copyLabel,
  copiedLabel,
  variant = 'contained',
  ...rest
}) => {
  const { t } = useTranslation();
  const { copied, copy } = useLinkCopy(url, copiedProp, onCopy);
  return (
    <Button
      {...rest}
      variant={variant}
      color={copied ? 'success' : 'primary'}
      startIcon={copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />}
      onClick={copy}
    >
      {copied
        ? (copiedLabel ?? t('common.copied', 'Copied!'))
        : (copyLabel ?? t('common.copyLink', 'Copy link'))}
    </Button>
  );
};

export interface ShareLinkBlockProps {
  url: string;
  qrSize?: number;
  qrPadding?: number;
  /** `button`: full-width copy button; `field`: read-only field with a copy icon. */
  copyControl?: 'button' | 'field';
  copied?: boolean;
  onCopy?: () => void;
  copyLabel?: string;
  copiedLabel?: string;
  /** Rendered between the QR code and the copy control. */
  children?: React.ReactNode;
  sx?: SxProps<Theme>;
}

export const ShareLinkBlock: React.FC<ShareLinkBlockProps> = ({
  url,
  qrSize,
  qrPadding,
  copyControl = 'button',
  copied: copiedProp,
  onCopy,
  copyLabel,
  copiedLabel,
  children,
  sx,
}) => {
  const { t } = useTranslation();
  const { copied, copy } = useLinkCopy(url, copiedProp, onCopy);
  const label = copyLabel ?? t('common.copy', 'Copy');
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, ...sx }}>
      <QrCodeBox value={url} size={qrSize} padding={qrPadding} />
      {children}
      {copyControl === 'field' ? (
        <TextField
          value={url}
          size="small"
          fullWidth
          slotProps={{
            htmlInput: { 'aria-label': label },
            input: {
              readOnly: true,
              endAdornment: (
                <InputAdornment position="end">
                  <Tooltip title={copied ? (copiedLabel ?? t('common.copied', 'Copied!')) : label}>
                    <IconButton
                      onClick={copy}
                      aria-label={label}
                      edge="end"
                      color={copied ? 'success' : 'primary'}
                    >
                      {copied ? <CheckRoundedIcon /> : <ContentCopyRoundedIcon />}
                    </IconButton>
                  </Tooltip>
                </InputAdornment>
              ),
            },
          }}
        />
      ) : (
        <CopyLinkButton
          url={url}
          copied={copied}
          onCopy={copy}
          copyLabel={copyLabel}
          copiedLabel={copiedLabel}
          fullWidth
        />
      )}
    </Box>
  );
};
