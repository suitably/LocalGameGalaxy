import React, { useLayoutEffect, useState } from 'react';
import { Alert, Box, Button, Container, Divider, Paper, Typography } from '@mui/material';
import SettingsEthernetRoundedIcon from '@mui/icons-material/SettingsEthernetRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PartyShareCard } from '../../features/party/components/PartyShareCard';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';
import { settingsPath } from '../../lib/settingsRoutes';
import { openRoomForGame, PartyRoomNotices, useHostSeat } from '../../modules/party';
import { useWebRTC } from './audio/webRTCContextCore';
import { ConnectedPhones } from './components/connect/ConnectedPhones';
import { ConnectionOptions } from './components/connect/ConnectionOptions';
import { DirectPhoneLink } from './components/connect/DirectPhoneLink';
import { ScanToJoinButton } from './components/connect/ScanToJoinButton';
import { useMelodiqInvite } from './hooks/useMelodiqInvite';
import { replaceOwnEntry } from '../../lib/webBack';

/** The room's own invite card, with its QR code open. */
const RoomInvite: React.FC<{ room: string; url: string }> = ({ room, url }) => {
  const { copied, copy } = useCopyToClipboard();
  const [showQr, setShowQr] = useState(true);
  const amIHost = useHostSeat(room) !== 'other';
  return (
    <PartyShareCard
      lobby={{
        roomId: room,
        amIHost,
        shareUrl: url,
        copied,
        showQr,
        setShowQr,
        handleCopyLink: (link = url) => void copy(link),
      }}
    />
  );
};

/**
 * "Connect phones" (#1268): opens this device's party room for Melodiq, the host stays in the
 * game, and shows the room's invite. Title and back arrow come from useMelodiqHeader.
 */
export const MelodiqConnection: React.FC<{ songAwaitsPhone?: boolean }> = ({
  songAwaitsPhone = false,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeTrackerUrls } = useWebRTC();
  const { room, roomUrl, directUrl } = useMelodiqInvite();

  const openRoom = () => {
    const code = openRoomForGame('melodiq', room);
    replaceOwnEntry(() => navigate(`/games/melodiq?room=${code}`, { replace: true }));
  };
  useLayoutEffect(() => {
    openRoom();
    // Before the first paint, so the button below does not flash. Once per visit of this page: it must not take the room up again when the host leaves it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Container maxWidth="sm" sx={{ py: { xs: 2, sm: 4 }, px: { xs: 1, sm: 2 } }}>
      <Paper sx={{ p: { xs: 2, sm: 3 }, display: 'flex', flexDirection: 'column', gap: 2 }}>
        {songAwaitsPhone && (
          <Alert severity="info">{t('melodiq.singer_question.song_awaits_phone')}</Alert>
        )}
        <Typography variant="body1" color="text.secondary">
          {t('melodiq.connection_description')}
        </Typography>
        {/* The host ended the game in the room while this page was kept in the background */}
        {!room && (
          <Button variant="contained" onClick={openRoom} sx={{ minHeight: 44 }}>
            {t('common.a11y.connect_phones')}
          </Button>
        )}
        {room && roomUrl && (
          <>
            <Box>
              <PartyRoomNotices roomId={room} showHostAway={false} />
              <RoomInvite room={room} url={roomUrl} />
              {activeTrackerUrls.length > 0 && <DirectPhoneLink room={room} url={directUrl} />}
            </Box>
            <ConnectedPhones room={room} />
          </>
        )}
        <Divider />
        <ConnectionOptions />
        <Divider />
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <ScanToJoinButton />
          <Button
            startIcon={<SettingsEthernetRoundedIcon />}
            onClick={() => navigate(settingsPath({ kind: 'app', section: 'connectivity' }))}
            sx={{ minHeight: 44 }}
          >
            {t('melodiq.connect.settings')}
          </Button>
        </Box>
      </Paper>
    </Container>
  );
};
