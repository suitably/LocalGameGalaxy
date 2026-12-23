/**
 * Join link, copy and QR code [ID: COMP-PARTY-SHARE-CARD]
 */
import React from 'react';
import { Box, Card, IconButton, Tooltip, Typography } from '@mui/material';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import { useTranslation } from 'react-i18next';
import { CopyLinkButton, QrCodeBox } from '../../../modules/sharing/ShareLinkBlock';
import {
  inviteUrlFor,
  usePartyDirectHost,
  usePartyQrHost,
  usePartyQrRelay,
} from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';
import { PartyDirectScan } from './PartyDirectScan';

/** What the card needs of a lobby; Melodiq's "Connect phones" page gives its own (#1268). */
export type PartyInvite = Pick<
  PartyLobbyController,
  'copied' | 'showQr' | 'setShowQr' | 'handleCopyLink' | 'shareUrl' | 'amIHost' | 'roomId'
>;

export const PartyShareCard: React.FC<{ lobby: PartyInvite }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { copied, showQr, setShowQr, handleCopyLink, shareUrl, amIHost, roomId } = lobby;
  // The host's QR code also carries an offer for a direct connection (ADR-0014); the copied
  // link does not, because an offer works once and only on the same network.
  // With a room listener on the host device (ADR-0014 path A) the QR code and the copied link
  // carry the listener's join data instead: one scan, no answer code, the same for every guest.
  // Asked without the QR code open, so the copied link has it; opening the QR code asks again.
  const listener = usePartyDirectHost(roomId, amIHost, true, showQr);
  const twoScans = showQr && listener.checked && !listener.join;
  const asHost = usePartyQrHost(roomId, amIHost && twoScans);
  // A directly connected guest can add players for the host: its QR carries a host offer too.
  const asRelay = usePartyQrRelay(roomId, !amIHost && twoScans);
  const direct = amIHost ? asHost : asRelay;
  const copyUrl = inviteUrlFor(shareUrl, listener.join);
  const qrValue = inviteUrlFor(shareUrl, listener.join, direct.offer);
  const qrSize = listener.join ? 220 : direct.offer ? 260 : 160;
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
            {t('party.invitePrompt')}
          </Typography>
          <Box display="flex" gap={1}>
            <Tooltip title={showQr ? t('common.hideQrCode') : t('common.showQrCode')}>
              <IconButton
                size="small"
                onClick={() => setShowQr(!showQr)}
                color={showQr ? 'primary' : 'default'}
              >
                <QrCodeRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <CopyLinkButton
              url={copyUrl}
              size="small"
              variant="outlined"
              copied={copied}
              onCopy={() => handleCopyLink(copyUrl)}
              copyLabel={t('common.copyLink')}
              copiedLabel={t('common.copied')}
              sx={{ fontWeight: 'bold', borderRadius: 2 }}
            />
          </Box>
        </Box>

        {showQr && (
          <Box display="flex" flexDirection="column" alignItems="center" gap={1.5} py={1.5}>
            <QrCodeBox value={qrValue} size={qrSize} />
            {listener.join && (
              <Typography variant="body2" color="text.secondary" textAlign="center">
                {t('party.direct.listenerHint')}
                {listener.guests > 0 &&
                  ` ${t('party.direct.guestsConnected', { count: listener.guests })}`}
              </Typography>
            )}
            {!listener.join && direct.started && (
              <PartyDirectScan
                guests={direct.guests}
                acceptScan={direct.acceptScan}
                hint={t(amIHost ? 'party.direct.hostHint' : 'party.direct.relayHint')}
              />
            )}
          </Box>
        )}
      </Card>
    </>
  );
};
