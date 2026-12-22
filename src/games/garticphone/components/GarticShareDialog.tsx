import React from 'react';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import { useTranslation } from 'react-i18next';
import { shareOrigin } from '../../../lib/secondScreen';
import { getRoomKey } from '../../../modules/sync/roomKeys';
import { buildPartyShareUrl } from '../../../modules/party';
import { ShareLinkBlock } from '../../../modules/sharing/ShareLinkBlock';

const shareUrlFor = (roomId: string) =>
  buildPartyShareUrl({
    origin: shareOrigin(),
    pathname: window.location.pathname,
    roomId,
    roomKey: getRoomKey(roomId),
  });

interface GarticShareDialogProps {
  open: boolean;
  roomId: string;
  onClose: () => void;
}

export const GarticShareDialog: React.FC<GarticShareDialogProps> = ({ open, roomId, onClose }) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
        <ShareRoundedIcon color="primary" /> {t('party.shareLobby')}
      </DialogTitle>
      <DialogContent
        sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, pt: 1 }}
      >
        <Typography variant="body2" color="text.secondary" textAlign="center">
          {t('party.shareLobbyDesc')}
        </Typography>

        <ShareLinkBlock
          url={shareUrlFor(roomId)}
          qrSize={180}
          copyLabel={t('common.copyLink')}
          copiedLabel={t('common.copied')}
          sx={{ width: '100%' }}
        >
          <Chip
            label={`${t('party.room')}: ${roomId}`}
            color="primary"
            variant="filled"
            sx={{ fontWeight: 800, fontSize: '1rem', px: 1, py: 2 }}
          />
        </ShareLinkBlock>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
};
