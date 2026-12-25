// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../hooks/SettingsContext';
import { MelodiqSession } from './MelodiqSession';
import { song } from './testing/singerQuestionFixtures';
import { TV_GAME_STATE_EVENT } from './logic/windowEvents';
import type { MelodiqSessionProps } from './types';

const env = vi.hoisted(() => ({
  rtc: { manager: null, activePeers: [], activeTrackerUrls: [] },
  queue: [] as { song: { title: string } }[],
  media: { audioSrc: 'https://server/song.mp3', videoSrc: null, vocalsSrc: null },
  wakeLock: false,
}));
vi.mock('react-i18next', async (importOriginal) => {
  const t = (key: string) => key;
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t, i18n: {} }) };
});
vi.mock('../audio/webRTCContextCore', () => ({ useWebRTC: () => env.rtc }));
vi.mock('../hooks/queueContext', () => ({ useQueue: () => ({ queue: env.queue }) }));
vi.mock('../../../hooks/useWakeLock', () => ({
  useWakeLock: (enabled: boolean) => {
    env.wakeLock = enabled;
  },
}));
vi.mock('./hooks/useMediaLoaders', () => ({ useMediaLoaders: () => env.media }));
vi.mock('./logic/audioResume', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  waitForCanPlay: async () => {},
}));
// Canvas and layout have no meaning in happy-dom
vi.mock('./components/SessionLyricsVisualizer', () => ({ SessionLyricsVisualizer: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const FAILED = 'melodiq.session.audio_failed';
const RETRY = 'melodiq.session.audio_retry';
const EXIT = 'melodiq.session.exit';

let root: Root;
/** Name of the error the next `play()` calls reject with; null plays. */
let playError: string | null;
const onExit = vi.fn();
const onPlaybackUpdate = vi.fn();
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
const audio = () => document.querySelector('audio')!;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === label || b.getAttribute('aria-label') === label,
  );
const press = async (label: string) => {
  act(() => button(label)!.click());
  await settle();
};
const isFailedShown = () => document.body.textContent!.includes(FAILED);
/** What the phones and the TV are told (built from the scoring loop's reports). */
const reportedPlaying = () => onPlaybackUpdate.mock.lastCall![0].isPlaying;

const startSong = async (props: Partial<MelodiqSessionProps> = {}) => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <SettingsProvider>
        <MelodiqSession
          song={song}
          onExit={onExit}
          onPlaybackUpdate={onPlaybackUpdate}
          activeSessionOverride={[]}
          {...props}
        />
      </SettingsProvider>,
    ),
  );
  await settle();
};
const failLoading = async () => {
  act(() => void audio().dispatchEvent(new Event('error')));
  await settle();
};

beforeEach(() => {
  playError = null;
  env.queue = [];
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
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  onExit.mockClear();
  onPlaybackUpdate.mockClear();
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

    act(() => root.unmount());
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
