// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLocalMediaSync } from './useLocalMediaSync';

vi.mock('../../../../lib/utils/steadyTicker', () => ({ startSteadyTicker: () => () => {} }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let now = 0;
let frame: FrameRequestCallback | null = null;
let root: Root;

beforeEach(() => {
  now = 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frame = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A playing song with a paused background video and the given `#VIDEOGAP`. */
function playSong(videoGapSec: number) {
  const audio = { currentTime: 0, playbackRate: 1, paused: false, ended: false, readyState: 4 };
  const video = {
    currentTime: 0,
    playbackRate: 1,
    duration: 200,
    paused: true,
    seeking: false,
    readyState: 4,
    play: vi.fn(async () => void (video.paused = false)),
    pause: vi.fn(() => void (video.paused = true)),
  };
  const audioRef = { current: audio as unknown as HTMLAudioElement };
  const videoRef = { current: video as unknown as HTMLVideoElement };
  const vocalsRef = { current: null };
  function Probe() {
    useLocalMediaSync({ audioRef, videoRef, vocalsRef, isPlaying: true, videoGapSec });
    return null;
  }
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
  /** Runs the loop once at a song position; the video stands still in between. */
  const stepAt = (songTimeSec: number) => {
    now += 5000;
    audio.currentTime = songTimeSec;
    frame?.(now);
  };
  return { video, stepAt };
}

describe('useLocalMediaSync with #VIDEOGAP', () => {
  it('starts and holds the video at the song position plus the gap', () => {
    const { video, stepAt } = playSong(12.5);
    stepAt(4);
    expect(video.paused).toBe(false);
    expect(video.currentTime).toBe(16.5);
    stepAt(20);
    expect(video.currentTime).toBe(32.5);
  });

  it('keeps a video with a negative gap paused until the song reaches it', () => {
    const { video, stepAt } = playSong(-3);
    stepAt(2);
    expect(video.play).not.toHaveBeenCalled();
    stepAt(3.5);
    expect(video.paused).toBe(false);
    expect(video.currentTime).toBe(0.5);
    // rewound before its start
    stepAt(1);
    expect(video.paused).toBe(true);
  });

  it('leaves the video alone once its own end is reached', () => {
    const { video, stepAt } = playSong(100);
    stepAt(110);
    expect(video.play).not.toHaveBeenCalled();
  });
});
