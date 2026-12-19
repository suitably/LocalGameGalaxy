/**
 * Join link, copy and QR code [ID: COMP-PARTY-SHARE-CARD]
 */
import React from 'react';
import { Box, Card, IconButton, Tooltip, Typography } from '@mui/material';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import { useTranslation } from 'react-i18next';
import { CopyLinkButton, QrCodeBox } from '../../../modules/sharing/ShareLinkBlock';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';

export const PartyShareCard: React.FC<{ lobby: PartyLobbyController }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { copied, showQr, setShowQr, handleCopyLink, shareUrl } = lobby;
  return (
    <>
      {/* Share Link & QR Card */}
      <Card
        variant="outlined"
        sx={{
          p: 2,
          mb: 3,
          bgcolor: 'action.hover',
          borderRadius: 3,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        <Box display="flex" alignItems="center" justifyContent="space-between">
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            {t('party.invitePrompt', 'Freunde einladen: 1× scannen für den ganzen Abend!')}
          </Typography>
          <Box display="flex" gap={1}>
            <Tooltip
              title={
                showQr
                  ? t('common.hideQrCode', 'Hide QR code')
                  : t('common.showQrCode', 'Show QR code')
              }
            >
              <IconButton
                size="small"
                onClick={() => setShowQr(!showQr)}
                color={showQr ? 'primary' : 'default'}
              >
                <QrCodeRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <CopyLinkButton
              url={shareUrl}
              size="small"
              variant="outlined"
              copied={copied}
              onCopy={handleCopyLink}
              copyLabel={t('common.copyLink', 'Link kopieren')}
              copiedLabel={t('common.copied', 'Kopiert!')}
              sx={{ fontWeight: 'bold', borderRadius: 2 }}
            />
          </Box>
        </Box>

        {showQr && (
          <Box display="flex" justifyContent="center" py={1.5}>
            <QrCodeBox value={shareUrl} size={160} />
          </Box>
        )}
      </Card>
    </>
  );
};
