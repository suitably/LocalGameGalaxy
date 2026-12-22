import React from 'react';
import { Box, Typography, CircularProgress, Chip } from '@mui/material';
import GamepadIcon from '@mui/icons-material/GamepadRounded';
import { MelodiqSession } from './gameplay/MelodiqSession';
import { WebRTCMockProvider } from './audio/WebRTCContext';
import { QueueProvider } from './hooks/QueueProvider';
import { ScoreBoardQrCode } from './gameplay/ScoreBoardQrCode';
import { useTranslation } from 'react-i18next';
import { initMelodiqI18n } from './i18n';
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from '../../lib/safeArea';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useScreenOrientation } from '../../hooks/useScreenOrientation';
import { useTVReceiver } from './hooks/useTVReceiver';
import { TvThemeProvider } from '../../components/common/TvThemeProvider';
import { useIsTvMode } from '../../hooks/useIsTvMode';
import { TvScreenSessionContext } from './hooks/tvScreenSessionContext';

// Initialize i18n bundles at module load time to prevent setState side-effects during render
initMelodiqI18n();

const MelodiqTVScreen: React.FC = () => {
  const { t } = useTranslation();
  const isTvMode = useIsTvMode();
  useWakeLock(true);
  useScreenOrientation('landscape');

  const {
    activeSong,
    setActiveSong,
    passiveState,
    isConnected,
    hasScreenRoute,
    downloadingSong,
    sessionInfo,
    sessionResults,
    queue,
    screenLink,
  } = useTVReceiver();
  // A network screen whose link to the host dropped; it reconnects by itself
  const reconnecting = screenLink.kind === 'connecting';
  const status = isConnected
    ? t('melodiq.tv_menu.tv_connected')
    : !hasScreenRoute
      ? t('melodiq.tv_menu.tv_open_from_host')
      : reconnecting
        ? t('melodiq.tv_menu.tv_screen_joining', { party: screenLink.partyId })
        : t('melodiq.tv_menu.tv_waiting');

  if (downloadingSong) {
    return (
      <Box
        sx={{
          width: '100%',
          height: '100dvh',
          bgcolor: 'background.default',
          color: 'text.primary',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}
      >
        <CircularProgress size={100} thickness={4} sx={{ color: 'primary.text' }} />
        <Typography variant="h3" fontWeight="bold">
          {t('melodiq.waiting_for_download')}
        </Typography>
        <Typography variant="h4" color="text.secondary">
          {downloadingSong.artist} - {downloadingSong.title}
        </Typography>
      </Box>
    );
  }

  if (activeSong) {
    return (
      <TvScreenSessionContext.Provider value={sessionInfo}>
        <QueueProvider remoteQueue={queue}>
          <WebRTCMockProvider
            partyId={sessionInfo.partyId}
            activeTrackerUrls={sessionInfo.activeTrackerUrls}
          >
            {/* No header on this route: the stage gets the whole screen */}
            <Box
              sx={{
                width: '100%',
                height: '100dvh',
                boxSizing: 'border-box',
                pt: SAFE_TOP,
                pb: SAFE_BOTTOM,
                pl: SAFE_LEFT,
                pr: SAFE_RIGHT,
                bgcolor: 'black',
                overflow: 'hidden',
              }}
            >
              {reconnecting && (
                <Chip
                  icon={<CircularProgress size={16} color="inherit" />}
                  label={t('melodiq.tv_menu.tv_screen_reconnecting')}
                  sx={{
                    position: 'fixed',
                    top: `calc(16px + ${SAFE_TOP})`,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    zIndex: 'snackbar',
                  }}
                />
              )}
              {/* Positioned: the score board covers this box, inside the safe areas */}
              <Box
                sx={{
                  position: 'relative',
                  zIndex: 0,
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <MelodiqSession
                  key={activeSong.id}
                  song={activeSong}
                  initialTime={activeSong.initialTime || 0}
                  isTVMode={isTvMode}
                  isPassive={true}
                  passiveState={passiveState}
                  passiveResults={
                    sessionResults?.songId === activeSong.id ? sessionResults.results : undefined
                  }
                  onExit={() => setActiveSong(null)}
                  muteAudio={false}
                  uiScale={2.0}
                />
              </Box>
            </Box>
          </WebRTCMockProvider>
        </QueueProvider>
      </TvScreenSessionContext.Provider>
    );
  }

  return (
    <TvScreenSessionContext.Provider value={sessionInfo}>
      <WebRTCMockProvider
        partyId={sessionInfo.partyId}
        activeTrackerUrls={sessionInfo.activeTrackerUrls}
      >
        <Box
          sx={{
            width: '100%',
            height: '100dvh',
            bgcolor: 'background.default',
            color: 'text.primary',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 3,
            p: 3,
          }}
        >
          <GamepadIcon
            sx={{ fontSize: 80, color: isConnected ? 'success.main' : 'text.disabled' }}
          />
          <Typography variant="h2" fontWeight="bold">
            {t('melodiq.tv_menu.tv_title')}
          </Typography>
          <Typography variant="h5" color="text.secondary" role="status">
            {status}
          </Typography>

          <ScoreBoardQrCode sx={{ maxWidth: 450, width: '100%', mt: 1 }} />

          {!isConnected && (
            <Box sx={{ mt: 1 }}>
              <Typography variant="body2" color="text.secondary" sx={{ opacity: 0.7 }}>
                {t('melodiq.tv_menu.tv_stuck')}
              </Typography>
            </Box>
          )}
        </Box>
      </WebRTCMockProvider>
    </TvScreenSessionContext.Provider>
  );
};

export const MelodiqTV: React.FC = () => (
  <TvThemeProvider>
    <MelodiqTVScreen />
  </TvThemeProvider>
);
