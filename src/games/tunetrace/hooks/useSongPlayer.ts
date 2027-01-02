import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createYouTubePlayer,
  ensureYouTubeIframeApi,
  type YTPlayerInstance,
} from '../../../modules/youtube';
import { jumpTarget } from '../logic/jump';
import { rememberPlayable } from '../logic/library';
import { FROM_START, openAgain, STALL_MS, type Opening } from '../logic/stoppedSong';

export type PlayerStatus = 'loading' | 'paused' | 'playing' | 'unavailable' | 'offline';

/** Player states of the IFrame API. */
const UNSTARTED = -1;
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;
/** How often to look whether the allowed part of the song is over. */
const CLIP_CHECK_MS = 200;
/** So long after a jump the player can still tell the time from before it. */
const JUMP_SETTLES_MS = 1000;
/** Errors about the video itself: bad id, gone, not embeddable. Others can pass by themselves. */
const REFUSED = new Set<unknown>([2, 100, 101, 150]);

interface Reopened extends Opening {
  videoId: string;
  /** Starts by itself; not when the player had paused the song. */
  isPlaying: boolean;
}

/**
 * Plays one YouTube video inside the element of `containerRef`, starting by itself where allowed.
 * `onUnavailable` is called when YouTube does not play this video here. With `clipSeconds` only so
 * much of the start plays, as often as the player likes. A song YouTube stops in the middle goes on
 * in a new player; where that does not help, `isStopped` says so and the song waits at its start.
 * `jump` goes back or forward by seconds.
 */
export function useSongPlayer(videoId: string, onUnavailable?: () => void, clipSeconds = 0) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const lastJump = useRef({ target: 0, at: Infinity });
  /** Seconds of this player that jumps skipped; less than 0 when they went back. */
  const jumped = useRef(0);
  const [status, setStatus] = useState<PlayerStatus>('loading');
  /** Set once YouTube stopped this video. */
  const [reopened, setReopened] = useState<Reopened | null>(null);
  const again = reopened?.videoId === videoId ? reopened : null;
  /** Where the song is, also right after a jump. */
  const position = useCallback((player: YTPlayerInstance) => {
    const { target, at } = lastJump.current;
    return Date.now() - at < JUMP_SETTLES_MS ? target : player.getCurrentTime();
  }, []);
  const unavailable = useRef(onUnavailable);
  useEffect(() => {
    unavailable.current = onUnavailable;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let active = true;
    let player: YTPlayerInstance | null = null;
    let hasPlayed = false;
    // Until it plays, the player does not tell the place it was opened at.
    lastJump.current = { target: again?.start ?? 0, at: Infinity };
    jumped.current = 0;
    let isPaused = again?.isPlaying === false;
    /** This video plays here: it did in this player, or in the one before that was stopped. */
    const isPlayable = () => hasPlayed || again?.isResumed === true;
    let stall: ReturnType<typeof setTimeout> | undefined;
    // A reopened song keeps its status, so the time limit of a turn goes on.
    setStatus((now) => (again ? now : 'loading'));
    const reopen = (stoppedAt: number) => {
      active = false;
      clearTimeout(stall);
      const next = openAgain(again ?? FROM_START, stoppedAt, jumped.current);
      if (!next.isResumed) setStatus('paused');
      setReopened({ videoId, ...next, isPlaying: next.isResumed && !isPaused });
    };
    /** Opens the song again when nothing comes; not without a network, where a new player is lost. */
    const expectData = (place: () => number) => {
      clearTimeout(stall);
      stall = setTimeout(() => (navigator.onLine ? reopen(place()) : expectData(place)), STALL_MS);
    };
    if (again?.isResumed) expectData(() => again.start);

    // The API replaces the element it gets with an iframe, so it gets one React does not know.
    const target = document.createElement('div');
    container.replaceChildren(target);

    ensureYouTubeIframeApi()
      .then(() => {
        if (!active) return;
        player = createYouTubePlayer(target, {
          videoId,
          playerVars: again ? { start: again.start, autoplay: again.isPlaying ? 1 : 0 } : undefined,
          events: {
            onReady: (event) => {
              if (!active) return;
              clearTimeout(stall);
              playerRef.current = event.target;
              setStatus((now) => (now === 'loading' || (again && !hasPlayed) ? 'paused' : now));
            },
            onStateChange: ({ data, target: current }) => {
              if (!active) return;
              clearTimeout(stall);
              isPaused = data === PAUSED || data === ENDED || (isPaused && data === UNSTARTED);
              if (data === BUFFERING) {
                if (isPlayable()) expectData(() => position(current));
                return;
              }
              setStatus(data === PLAYING ? 'playing' : 'paused');
              if (data !== PLAYING) return;
              hasPlayed = true;
              if (lastJump.current.at === Infinity) lastJump.current.at = -Infinity;
              void rememberPlayable(videoId, true).catch(() => {});
            },
            onError: ({ data, target: current }) => {
              if (!active) return;
              const isRefused = REFUSED.has(data);
              // It plays here, so another video or "blocked" would be wrong.
              if (isPlayable() && !isRefused) return reopen(position(current));
              if (isRefused) void rememberPlayable(videoId, false).catch(() => {});
              setStatus('unavailable');
              unavailable.current?.();
            },
          },
        });
      })
      .catch(() => active && setStatus('offline'));

    return () => {
      active = false;
      clearTimeout(stall);
      playerRef.current = null;
      player?.destroy?.();
      container.replaceChildren();
    };
  }, [videoId, again, position]);

  const seek = useCallback(
    (player: YTPlayerInstance, target: number) => {
      jumped.current += target - position(player);
      lastJump.current = { target, at: Date.now() };
      player.seekTo(target, true);
    },
    [position],
  );

  useEffect(() => {
    if (!clipSeconds || status !== 'playing') return;
    const timer = setInterval(() => {
      const player = playerRef.current;
      if (!player || player.getCurrentTime() < clipSeconds) return;
      // Back to the start at once: right after a jump the player still tells the old time.
      player.pauseVideo();
      seek(player, 0);
    }, CLIP_CHECK_MS);
    return () => clearInterval(timer);
  }, [clipSeconds, status, seek]);

  const toggle = useCallback(() => {
    const player = playerRef.current;
    if (player) return status === 'playing' ? player.pauseVideo() : player.playVideo();
    // The reopened song has no player yet, or never gets this one: take another.
    if (!again) return;
    setStatus('paused');
    setReopened({ ...again, isResumed: true, isPlaying: status !== 'playing' });
  }, [status, again]);

  const jump = useCallback(
    (step: number) => {
      const player = playerRef.current;
      if (!player) return;
      // Several quick taps add up.
      seek(player, jumpTarget(position(player), step, player.getDuration(), clipSeconds));
    },
    [clipSeconds, position, seek],
  );

  const isStopped = again !== null && !again.isResumed && status === 'paused';
  return { containerRef, status, isStopped, toggle, jump };
}
