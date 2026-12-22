/**
 * A link with copy, share and QR code [ID: DRAWPOT-SHARE-LINK]
 */
import React, { useState } from 'react';
import {
  Box,
  Button,
  Card,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import { useTranslation } from 'react-i18next';
import { useShareOrCopy } from '../../../modules/sharing';
import { CopyLinkButton, QrCodeBox } from '../../../modules/sharing/ShareLinkBlock';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';

interface ShareLinkCardProps {
  label: string;
  hint?: string;
  url: string;
  shareTitle: string;
  shareText: string;
  defaultQr?: boolean;
}

export const ShareLinkCard: React.FC<ShareLinkCardProps> = ({
  label,
  hint,
  url,
  shareTitle,
  shareText,
  defaultQr = false,
}) => {
  const { t } = useTranslation();
  const { copied, share } = useShareOrCopy();
  const { copied: justCopied, copy: copyUrl } = useCopyToClipboard();
  const [showQr, setShowQr] = useState(defaultQr);

  const copy = async () => {
    await copyUrl(url);
  };
  const done = copied || justCopied;

  return (
    <Card
      variant="outlined"
      sx={{ p: 2, borderRadius: 3, display: 'flex', flexDirection: 'column', gap: 1.5 }}
    >
      <Box>
        <Typography variant="subtitle2" fontWeight={700}>
          {label}
        </Typography>
        {hint && (
          <Typography variant="body2" color="text.secondary">
            {hint}
          </Typography>
        )}
      </Box>
      <TextField
        value={url}
        size="small"
        fullWidth
        slotProps={{
          htmlInput: { readOnly: true, 'aria-label': label },
          input: { sx: { fontFamily: 'monospace', fontSize: '0.8125rem' } },
        }}
        onFocus={(e) => e.target.select()}
      />
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <CopyLinkButton url={url} size="small" copied={done} onCopy={copy} />
        <Button
          size="small"
          variant="outlined"
          startIcon={<ShareRoundedIcon />}
          onClick={() => share(shareTitle, `${shareText}\n${url}`)}
        >
          {t('drawpot.share.share')}
        </Button>
        <Tooltip title={t('drawpot.share.qr')}>
          <IconButton
            size="small"
            aria-label={t('drawpot.share.qr')}
            aria-pressed={showQr}
            onClick={() => setShowQr((v) => !v)}
            color={showQr ? 'primary' : 'default'}
          >
            <QrCodeRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
      {showQr && (
        <Box display="flex" justifyContent="center" py={1}>
          <QrCodeBox value={url} size={180} />
        </Box>
      )}
    </Card>
  );
};
