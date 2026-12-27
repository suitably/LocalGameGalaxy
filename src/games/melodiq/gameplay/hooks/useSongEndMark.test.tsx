// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSongEndMark } from './useSongEndMark';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
afterEach(() => act(() => root.unmount()));

function setup(endSec: number | null) {
  const audio = Object.assign(new EventTarget(), {
    currentTime: 0,
    paused: false,
    ended: false,
    pause: vi.fn(() => void (audio.paused = true)),
  });
  const audioRef = { current: audio as unknown as HTMLAudioElement };
  const onEnd = vi.fn();
  function Probe() {
    useSongEndMark({ audioRef, audioSrc: 'a.mp3', endSec, onEnd });
    return null;
  }
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
  const playTo = (time: number) => {
    audio.paused = false;
    audio.currentTime = time;
    audio.dispatchEvent(new Event('timeupdate'));
  };
  return { audio, onEnd, playTo };
}

describe('useSongEndMark', () => {
  it('pauses the audio and ends the song once at the mark', () => {
    const { audio, onEnd, playTo } = setup(100);
    playTo(99.9);
    expect(onEnd).not.toHaveBeenCalled();
    playTo(100.1);
    playTo(100.2);
    expect(audio.pause).toHaveBeenCalled();
    expect(audio.paused).toBe(true);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('ends it again after a jump back', () => {
    const { onEnd, playTo } = setup(100);
    playTo(101);
    playTo(5);
    playTo(101);
    expect(onEnd).toHaveBeenCalledTimes(2);
  });

  it('leaves the end of the file to the ended event', () => {
    const { audio, onEnd, playTo } = setup(100);
    audio.ended = true;
    playTo(100);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('does nothing without a mark', () => {
    const { onEnd, playTo } = setup(null);
    playTo(1000);
    expect(onEnd).not.toHaveBeenCalled();
  });
});
