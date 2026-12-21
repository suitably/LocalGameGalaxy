/**
 * Guest: the code the host scans for a direct connection [ID: COMP-PARTY-DIRECT-LINK-CARD]
 * (ADR-0014 path B). The lobby below keeps working over the connection services meanwhile.
 */
import React, { useState } from 'react';
import { Alert, Box, Button, Card, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { QrCodeBox } from '../../../modules/sharing/ShareLinkBlock';
import { usePartyDirectGuest, usePartyQrGuest } from '../../../modules/party';
import { listenerNotice } from './listenerNotice';

export const PartyDirectLinkCard: React.FC<{ roomId: string; isHost: boolean }> = ({
  roomId,
  isHost,
}) => {
  const { t } = useTranslation();
  // Join data of a room listener in the invite link wins: one scan is enough then (path A).
  const viaListener = usePartyDirectGuest(roomId, isHost);
  const link = usePartyQrGuest(roomId, isHost || viaListener.wanted);
  // What was closed: an alert's text key, or `card`. A later, different message still shows.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const alert = (severity: 'success' | 'info', key: string) =>
    dismissed === key ? null : (
      <Alert severity={severity} onClose={() => setDismissed(key)} sx={{ mb: 2 }}>
        {t(key)}
      </Alert>
    );
  if (viaListener.wanted) {
    const notice = listenerNotice(viaListener.link);
    return notice && alert(notice.severity, notice.key);
  }
  if (!link || dismissed === 'card') return null;

  if (link.state === 'open') return alert('success', 'party.direct.guestConnected');
  if (link.state === 'failed' || link.state === 'closed') {
    return alert('info', `party.direct.guest_${link.state}`);
  }
  if (!link.answerText) return null;

  return (
    <Card
      variant="outlined"
      sx={{
        p: 2,
        mb: 2,
        borderRadius: 3,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1.5,
      }}
    >
      <Typography variant="subtitle1" fontWeight={700} textAlign="center">
        {t('party.direct.guestTitle')}
      </Typography>
      <QrCodeBox value={link.answerText} size={240} label={t('party.direct.guestQrLabel')} />
      <Typography variant="body2" color="text.secondary" textAlign="center">
        {t('party.direct.guestHint')}
      </Typography>
      <Box>
        <Button size="small" onClick={() => setDismissed('card')}>
          {t('party.direct.notNow')}
        </Button>
      </Box>
    </Card>
  );
};
