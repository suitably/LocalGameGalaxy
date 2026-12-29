// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  audio,
  button,
  endSong,
  env,
  EXIT,
  isFailedShown,
  onExit,
  press,
  reportedPlaying,
  RETRY,
  settle,
  startSong,
} from './testing/songAudioHarness';
import { TV_GAME_STATE_EVENT } from './logic/windowEvents';

/** Name of the error the next `play()` calls reject with; null plays. */
let playError: string | null;
const failLoading = async () => {
  act(() => void audio().dispatchEvent(new Event('error')));
  await settle();
};

beforeEach(() => {
  playError = null;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  // Like a browser: `paused` is false as soon as play() was allowed, and stays so when the
  // source then turns out not to load
  let paused = true;
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
    paused = true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {
    paused = true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {
    if (playError !== 'NotAllowedError') paused = false;
    if (playError) throw new DOMException('play() failed', playError);
  });
});
afterEach(() => {
  endSong();
  vi.restoreAllMocks();
});

describe('a song whose audio cannot be loaded or played (#1466)', () => {
  it('plays a song that loads, without a notice', async () => {
    await startSong();
    expect(env.wakeLock).toBe(true);
    expect(reportedPlaying()).toBe(true);
    expect(isFailedShown()).toBe(false);
  });

  it('says so and does not count as playing when play() rejects', async () => {
    playError = 'NotSupportedError';
    await startSong();
    expect(isFailedShown()).toBe(true);
    expect(env.wakeLock).toBe(false);
    expect(reportedPlaying()).toBe(false);
  });

  it('stops and says so when the source fails in the middle of the song', async () => {
    await startSong();
    await failLoading();
    expect(isFailedShown()).toBe(true);
    expect(env.wakeLock).toBe(false);
    expect(reportedPlaying()).toBe(false);
  });

  it('loads the source again and goes on where it stopped', async () => {
    await startSong();
    audio().currentTime = 42;
    await failLoading();
    playError = 'NotSupportedError';
    await press(RETRY);
    expect(isFailedShown()).toBe(true);

    playError = null;
    audio().currentTime = 0;
    await press(RETRY);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(2);
    expect(audio().currentTime).toBe(42);
    expect(isFailedShown()).toBe(false);
    expect(env.wakeLock).toBe(true);
  });

  it('leaves the song, or goes on with the queue', async () => {
    playError = 'NotSupportedError';
    await startSong();
    await press(EXIT);
    // Not forced home: the caller plays the next queue entry, if there is one
    expect(onExit).toHaveBeenCalledWith(false);

    endSong();
    env.queue = [{ song: { title: 'Next one' } }];
    await startSong();
    expect(button(EXIT)).toBeUndefined();
    expect(button('melodiq.scoreboard_next_song')).toBeDefined();
  });

  it('is no error when the browser only wants a tap first', async () => {
    playError = 'NotAllowedError';
    await startSong();
    expect(isFailedShown()).toBe(false);
    expect(env.wakeLock).toBe(false);

    playError = null;
    await press('melodiq.play_pause');
    expect(env.wakeLock).toBe(true);
  });

  it('is no error when a pause interrupts play()', async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(async function (
      this: HTMLMediaElement,
    ) {
      this.pause();
      throw new DOMException('interrupted by pause()', 'AbortError');
    });
    await startSong();
    expect(isFailedShown()).toBe(false);
    expect(env.wakeLock).toBe(false);
  });

  it('says so on the TV without buttons: the host keeps control', async () => {
    await startSong({ isPassive: true, isTVMode: true });
    await failLoading();
    expect(isFailedShown()).toBe(true);
    expect(button(RETRY)).toBeUndefined();
    expect(button(EXIT)).toBeUndefined();
  });

  it('loads the audio of the TV again when the host goes on', async () => {
    const hostSays = async (isPlaying: boolean) => {
      const detail = {
        players: [],
        isPlaying,
        isFinished: false,
        isPausedForScore: false,
        currentTime: 42,
      };
      act(() => void window.dispatchEvent(new CustomEvent(TV_GAME_STATE_EVENT, { detail })));
      await settle();
    };
    await startSong({ isPassive: true, isTVMode: true });
    await hostSays(true);
    await failLoading();
    await hostSays(true);
    expect(HTMLMediaElement.prototype.load).not.toHaveBeenCalled();

    await hostSays(false);
    await hostSays(true);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(1);
    expect(isFailedShown()).toBe(false);
    expect(audio().paused).toBe(false);
    expect(audio().currentTime).toBeCloseTo(42, 0);
  });
});
