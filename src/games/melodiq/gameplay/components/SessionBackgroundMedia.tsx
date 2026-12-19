import React, { useMemo, useState, useCallback } from 'react';
import { Box, Typography, Snackbar, Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { YouTubeBackgroundPlayer } from '../YouTubeBackgroundPlayer';
import { getYouTubeVideoId } from '../youtubeApi';
import { useYouTubeConsentGate } from '../hooks/useYouTubeConsentGate';
import { YouTubeConsentDialog } from './YouTubeConsentDialog';
import type { YouTubeConsent } from '../youtubeConsent';
import { safeMediaSrc } from '../../../../lib/url/safeUrl';
import { clickableProps } from '../../../../lib/a11y';

export interface SessionBackgroundMediaProps {
  videoSrc?: string | null;
  hideBackgroundVideo?: boolean;
  fallbackBackgroundUrl?: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  initialTime?: number;
  videoError: string | null;
  showVideoErrors?: boolean;
  setVideoError: (err: string | null) => void;
  passivePlayBlocked: boolean;
  isPassive: boolean;
  /** The host's YouTube answer, followed by a passive display (TV, phone). */
  hostYouTubeConsent?: YouTubeConsent;
  onPassiveUnblock: () => void;
}

export const SessionBackgroundMedia: React.FC<SessionBackgroundMediaProps> = ({
  videoSrc,
  hideBackgroundVideo = false,
  fallbackBackgroundUrl,
  videoRef,
  initialTime,
  videoError,
  showVideoErrors = false,
  setVideoError,
  passivePlayBlocked,
  isPassive,
  hostYouTubeConsent,
  onPassiveUnblock,
}) => {
  const { t } = useTranslation();
  const youTubeVideoId = useMemo(() => getYouTubeVideoId(videoSrc || undefined), [videoSrc]);
  const [youTubeFailed, setYouTubeFailed] = useState(false);
  // A new source gets a fresh attempt: reset during render, not in an effect (#846)
  const [failedCheckSrc, setFailedCheckSrc] = useState(videoSrc);
  if (failedCheckSrc !== videoSrc) {
    setFailedCheckSrc(videoSrc);
    setYouTubeFailed(false);
  }
  const youTubeConsent = useYouTubeConsentGate(videoSrc, hideBackgroundVideo, {
    isPassive,
    hostConsent: hostYouTubeConsent,
  });
  const youTubeAllowed = youTubeConsent.allowed;
  // without consent a YouTube background is skipped like a failed one: the fallback shows
  const youTubeBlocked = !!youTubeVideoId && (youTubeFailed || !youTubeAllowed);

  const handleYouTubeError = useCallback(
    (err: unknown) => {
      console.warn('YouTube video player reported:', err);
      if (err === 101 || err === 150 || err === 100 || err === 2) {
        setYouTubeFailed(true);
        setVideoError(
          err === 101 || err === 150
            ? t('melodiq.session.video_embed_disabled')
            : t('melodiq.session.video_unavailable'),
        );
      }
    },
    [setVideoError, t],
  );

  return (
    <>
      <YouTubeConsentDialog
        open={youTubeConsent.pending}
        onAllow={youTubeConsent.allow}
        onDeny={youTubeConsent.deny}
      />
      {videoSrc &&
        !hideBackgroundVideo &&
        (youTubeVideoId ? (
          youTubeBlocked ? null : (
            <YouTubeBackgroundPlayer
              key={youTubeVideoId}
              videoId={youTubeVideoId}
              videoRef={videoRef}
              initialTime={initialTime}
              onError={handleYouTubeError}
            />
          )
        ) : (
          <video
            ref={videoRef}
            src={safeMediaSrc(videoSrc)}
            muted
            playsInline
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              zIndex: 0,
              opacity: 1.0,
            }}
            onError={(e) => {
              console.warn('Video playback failed.', e);
              if (videoError !== t('melodiq.session.video_format_unsupported')) {
                setVideoError(t('melodiq.session.video_format_unsupported'));
              }
            }}
          />
        ))}
      {(!videoSrc || youTubeBlocked) &&
        !hideBackgroundVideo &&
        fallbackBackgroundUrl &&
        (fallbackBackgroundUrl.match(/\.(mp4|webm|mov|ogg)$/i) ? (
          <video
            src={fallbackBackgroundUrl}
            autoPlay
            loop
            muted
            playsInline
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              zIndex: 0,
              opacity: 1.0,
            }}
          />
        ) : (
          <img
            src={fallbackBackgroundUrl}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              zIndex: 0,
              opacity: 1.0,
            }}
            alt={t('melodiq.session.background_alt')}
          />
        ))}

      <Snackbar
        open={!!videoError && showVideoErrors}
        autoHideDuration={6000}
        onClose={() => setVideoError(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert onClose={() => setVideoError(null)} severity="warning" sx={{ width: '100%' }}>
          {videoError}
        </Alert>
      </Snackbar>

      {passivePlayBlocked && isPassive && (
        <Box
          {...clickableProps(onPassiveUnblock)}
          sx={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 100,
            bgcolor: 'rgba(0,0,0,0.85)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            gap: 2,
          }}
        >
          <Typography variant="h3" sx={{ color: 'text.primary', fontWeight: 'bold' }}>
            {t('melodiq.session.audio_blocked')}
          </Typography>
          <Typography variant="h5" sx={{ color: 'text.secondary' }}>
            {t('melodiq.session.tap_to_start')}
          </Typography>
        </Box>
      )}
    </>
  );
};
