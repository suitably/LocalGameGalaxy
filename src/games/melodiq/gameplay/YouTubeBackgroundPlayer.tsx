import React, { useEffect, useRef, useState, useId } from 'react';
import { Box } from '@mui/material';
import {
  createYouTubePlayer,
  disableYouTubeCaptions,
  ensureYouTubeIframeApi,
  type YTPlayerEvent,
  type YTPlayerInstance,
} from '../../../modules/youtube';
import { createYouTubeVideoAdapter } from './createYouTubeVideoAdapter';

interface YouTubeBackgroundPlayerProps {
  videoId: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  initialTime?: number;
  onError?: (error: unknown) => void;
}

export const YouTubeBackgroundPlayer: React.FC<YouTubeBackgroundPlayerProps> = ({
  videoId,
  videoRef,
  initialTime = 0,
  onError,
}) => {
  const id = useId();
  const containerId = `yt-bg-player-${id.replace(/[^a-zA-Z0-9]/g, '')}`;
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const [isPlayerVisible, setIsPlayerVisible] = useState(false);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const initialTimeRef = useRef(initialTime);
  initialTimeRef.current = initialTime;

  useEffect(() => {
    let isMounted = true;
    let isReady = false;

    const adapter = createYouTubeVideoAdapter({
      videoId,
      getPlayer: () => playerRef.current,
      isPlayerReady: () => isReady,
      initialTime: initialTimeRef.current,
    });

    (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current =
      adapter as unknown as HTMLVideoElement;

    const load = async () => {
      try {
        await ensureYouTubeIframeApi();
      } catch {
        return; // offline: the song goes on without its background video
      }
      if (!isMounted) return;

      const container = document.getElementById(containerId);
      if (!container) return;

      try {
        playerRef.current = createYouTubePlayer(containerId, {
          videoId,
          playerVars: { mute: 1 },
          events: {
            onReady: (event: YTPlayerEvent) => {
              if (!isMounted) return;
              isReady = true;
              disableYouTubeCaptions(event.target);
              try {
                event.target.mute();
                if (typeof event.target.setVolume === 'function') {
                  event.target.setVolume(0);
                }
                const pendingSeek = adapter.getPendingSeek();
                if (pendingSeek !== null) {
                  event.target.seekTo(pendingSeek, true);
                  adapter.clearPendingSeek();
                }
                if (adapter.getPendingPlay()) {
                  event.target.playVideo();
                } else {
                  event.target.pauseVideo();
                }
              } catch {
                // ignore initialization errors
              }
            },
            // Fires when the caption module loads, which can be after onReady
            onApiChange: (event: YTPlayerEvent) => disableYouTubeCaptions(event.target),
            onStateChange: (event: YTPlayerEvent) => {
              if (!isMounted) return;
              // Shown only while it runs: a paused player carries YouTube's own play button, next
              // to the stage's (#2505), an ended one suggests other videos
              if (event.data === 1) setIsPlayerVisible(true);
              else if (event.data === 2 || event.data === 0) setIsPlayerVisible(false);
            },
            onError: (event: YTPlayerEvent) => {
              console.warn('[YouTubeBackgroundPlayer] YouTube Player error:', event.data);
              onErrorRef.current?.(event.data);
            },
          },
        });
      } catch (err) {
        console.error('[YouTubeBackgroundPlayer] Failed to instantiate YT.Player:', err);
        onErrorRef.current?.(err);
      }
    };
    void load();

    return () => {
      isMounted = false;
      try {
        if (playerRef.current && typeof playerRef.current.destroy === 'function') {
          playerRef.current.destroy();
        }
      } catch {
        // ignore destroy error
      }
      playerRef.current = null;
      if (
        (videoRef as React.MutableRefObject<unknown>).current ===
        (adapter as unknown as HTMLVideoElement)
      ) {
        (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = null;
      }
    };
  }, [videoId, containerId, videoRef]);

  return (
    <Box
      sx={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        opacity: isPlayerVisible ? 1 : 0,
        // Fades in, but leaves at once: YouTube's button would show meanwhile
        transition: isPlayerVisible ? 'opacity 0.4s ease-in-out' : 'none',
      }}
    >
      <div
        id={containerId}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: '100vw',
          height: '56.25vw', // 16:9 aspect ratio
          minHeight: '100dvh',
          minWidth: '177.78dvh', // 16:9 aspect ratio
          transform: 'translate(-50%, -50%)',
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
};
