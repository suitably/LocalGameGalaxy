/**
 * The room's one invitation: QR code and link, folded to one row [ID: COMP-PARTY-SHARE-CARD]
 */
import React from 'react';
import { Box, Button, Card, Typography } from '@mui/material';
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
  const guestCount =
    listener.join && listener.guests > 0
      ? t('party.direct.guestsConnected', { count: listener.guests })
      : '';
  return (
    <Card
      variant="outlined"
      sx={{
        p: showQr ? 2 : 1.5,
        mb: 2,
        bgcolor: 'action.hover',
        borderRadius: 3,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1.5,
      }}
    >
      {showQr && (
        <>
          <Typography variant="body2" color="text.secondary" fontWeight={600} textAlign="center">
            {t('party.invitePrompt')}
          </Typography>
          <QrCodeBox value={qrValue} size={qrSize} />
        </>
      )}
      <Box display="flex" flexWrap="wrap" justifyContent="center" gap={1} width="100%">
        {!showQr && (
          <Button
            variant="outlined"
            startIcon={<QrCodeRoundedIcon />}
            aria-expanded={false}
            onClick={() => setShowQr(true)}
            sx={{ minHeight: 44, flexGrow: 1 }}
          >
            {t('party.invite')}
          </Button>
        )}
        <CopyLinkButton
          url={copyUrl}
          variant="outlined"
          copied={copied}
          onCopy={() => handleCopyLink(copyUrl)}
          copyLabel={t('common.copyLink')}
          copiedLabel={t('common.copied')}
          sx={{ minHeight: 44 }}
        />
        {showQr && (
          <Button onClick={() => setShowQr(false)} sx={{ minHeight: 44 }}>
            {t('common.hideQrCode')}
          </Button>
        )}
      </Box>
      {listener.join && (showQr || guestCount) && (
        <Typography variant="body2" color="text.secondary" textAlign="center">
          {showQr && t('party.direct.listenerHint')} {guestCount}
        </Typography>
      )}
      {showQr && !listener.join && direct.started && (
        <PartyDirectScan
          guests={direct.guests}
          acceptScan={direct.acceptScan}
          onScanStart={() => setShowQr(true)}
          hint={t(amIHost ? 'party.direct.hostHint' : 'party.direct.relayHint')}
        />
      )}
    </Card>
  );
};
