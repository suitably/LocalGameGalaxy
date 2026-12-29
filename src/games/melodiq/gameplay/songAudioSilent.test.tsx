// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { fakeMedia } from '../../../lib/companion/testing/fakeMedia';
import {
  audio,
  endSong,
  env,
  isFailedShown,
  press,
  reportedPlaying,
  RETRY,
  settle,
  startSong,
} from './testing/songAudioHarness';

describe('a song whose server goes silent (#2307)', () => {
  let media: ReturnType<typeof fakeMedia>;
  const pass = async (part: number) => {
    await act(() => vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS * part));
    await settle();
  };
  const vocals = () => document.querySelectorAll('audio')[1];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    media = fakeMedia();
  });
  afterEach(() => {
    endSong();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('says so when nothing comes at the start, and "try again" loads the song anew', async () => {
    await startSong();
    await pass(0.75);
    expect(isFailedShown()).toBe(false);
    await pass(0.25);
    expect(isFailedShown()).toBe(true);
    expect(audio().paused).toBe(true);

    await press(RETRY);
    expect(media.load).toHaveBeenCalledTimes(1);
    expect(isFailedShown()).toBe(false);
    act(() => media.receive(audio(), 4));
    await pass(2);
    expect(isFailedShown()).toBe(false);
    expect(reportedPlaying()).toBe(true);
  });

  it('says so in the middle of the song, and goes on where it stopped', async () => {
    await startSong();
    act(() => media.receive(audio(), 4));
    await pass(2);
    expect(reportedPlaying()).toBe(true);
    audio().currentTime = 42;
    act(() => media.runDry(audio()));
    await pass(1);
    expect(isFailedShown()).toBe(true);
    expect(reportedPlaying()).toBe(false);

    await press(RETRY);
    expect(audio().currentTime).toBe(42);
  });

  it('is no error when the song is paused', async () => {
    await startSong();
    act(() => media.receive(audio(), 4));
    await settle();
    act(() => media.runDry(audio()));
    await press('melodiq.play_pause');
    await pass(3);
    expect(isFailedShown()).toBe(false);
  });

  it('plays without the vocals when only they do not come', async () => {
    env.media.vocalsSrc = 'https://server/vocals.mp3';
    await startSong();
    act(() => media.receive(audio(), 4));
    await pass(0.75);
    expect(env.wakeLock).toBe(false);
    await pass(0.25);
    expect(vocals().paused).toBe(true);
    expect(env.wakeLock).toBe(true);
    expect(isFailedShown()).toBe(false);
  });

  it('takes the notice off a TV when the server answers after all', async () => {
    await startSong({ isPassive: true, isTVMode: true });
    act(() => void audio().play());
    await pass(1);
    expect(isFailedShown()).toBe(true);
    act(() => media.receive(audio(), 4));
    await settle();
    expect(isFailedShown()).toBe(false);
  });
});
