import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createYouTubePlayer,
  ensureYouTubeIframeApi,
  type YTPlayerInstance,
} from '../../../modules/youtube';
import { rememberPlayable } from '../logic/library';

export type PlayerStatus = 'loading' | 'paused' | 'playing' | 'unavailable' | 'offline';

/** Player states of the IFrame API. */
const PLAYING = 1;
const BUFFERING = 3;
/** How often to look whether the allowed part of the song is over. */
const CLIP_CHECK_MS = 200;
/** Errors about the video itself: bad id, gone, not embeddable. Others can pass by themselves. */
const REFUSED = new Set<unknown>([2, 100, 101, 150]);

/**
 * Plays one YouTube video inside the element of `containerRef`, starting by itself where allowed.
 * `onUnavailable` is called when YouTube does not play this video here. With `clipSeconds` only so
 * much of the start plays, as often as the player likes.
 */
export function useSongPlayer(videoId: string, onUnavailable?: () => void, clipSeconds = 0) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const [status, setStatus] = useState<PlayerStatus>('loading');
  const unavailable = useRef(onUnavailable);
  useEffect(() => {
    unavailable.current = onUnavailable;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let active = true;
    let player: YTPlayerInstance | null = null;
    setStatus('loading');

    // The API replaces the element it gets with an iframe, so it gets one React does not know.
    const target = document.createElement('div');
    container.replaceChildren(target);

    ensureYouTubeIframeApi()
      .then(() => {
        if (!active) return;
        player = createYouTubePlayer(target, {
          videoId,
          events: {
            onReady: (event) => {
              if (!active) return;
              playerRef.current = event.target;
              setStatus((now) => (now === 'loading' ? 'paused' : now));
            },
            onStateChange: ({ data }) => {
              if (!active || data === BUFFERING) return;
              setStatus(data === PLAYING ? 'playing' : 'paused');
              if (data === PLAYING) void rememberPlayable(videoId, true).catch(() => {});
            },
            onError: ({ data }) => {
              if (!active) return;
              if (REFUSED.has(data)) void rememberPlayable(videoId, false).catch(() => {});
              setStatus('unavailable');
              unavailable.current?.();
            },
          },
        });
      })
      .catch(() => active && setStatus('offline'));

    return () => {
      active = false;
      playerRef.current = null;
      player?.destroy?.();
      container.replaceChildren();
    };
  }, [videoId]);

  useEffect(() => {
    if (!clipSeconds || status !== 'playing') return;
    const timer = setInterval(() => {
      const player = playerRef.current;
      if (!player || player.getCurrentTime() < clipSeconds) return;
      // Back to the start at once: right after a jump the player still tells the old time.
      player.pauseVideo();
      player.seekTo(0, true);
    }, CLIP_CHECK_MS);
    return () => clearInterval(timer);
  }, [clipSeconds, status]);

  const toggle = useCallback(() => {
    if (status === 'playing') playerRef.current?.pauseVideo();
    else playerRef.current?.playVideo();
  }, [status]);

  return { containerRef, status, toggle };
}
