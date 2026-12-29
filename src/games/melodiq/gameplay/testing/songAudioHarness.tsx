/** The real session around a media element that the test moves: its sound, what it shows and tells. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import { SettingsProvider } from '../../hooks/SettingsContext';
import { MelodiqSession } from '../MelodiqSession';
import { song } from './singerQuestionFixtures';
import type { MelodiqSessionProps } from '../types';

const env = vi.hoisted(() => ({
  rtc: { manager: null, activePeers: [], activeTrackerUrls: [] },
  queue: [] as { song: { title: string } }[],
  media: {
    audioSrc: 'https://server/song.mp3',
    videoSrc: null,
    vocalsSrc: null as string | null,
  },
  wakeLock: false,
}));
vi.mock('react-i18next', async (importOriginal) => {
  const t = (key: string) => key;
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t, i18n: {} }) };
});
vi.mock('../../audio/webRTCContextCore', () => ({ useWebRTC: () => env.rtc }));
vi.mock('../../hooks/queueContext', () => ({ useQueue: () => ({ queue: env.queue }) }));
vi.mock('../../../../hooks/useWakeLock', () => ({
  useWakeLock: (enabled: boolean) => {
    env.wakeLock = enabled;
  },
}));
vi.mock('../hooks/useMediaLoaders', () => ({ useMediaLoaders: () => env.media }));
vi.mock('../logic/audioResume', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  waitForCanPlay: async () => {},
}));
// Canvas and layout have no meaning in happy-dom
vi.mock('../components/SessionLyricsVisualizer', () => ({ SessionLyricsVisualizer: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const FAILED = 'melodiq.session.audio_failed';
export const RETRY = 'melodiq.session.audio_retry';
export const EXIT = 'melodiq.session.exit';

let root: Root;
export const onExit = vi.fn();
const onPlaybackUpdate = vi.fn();
export const settle = () =>
  act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(20);
    else await new Promise<void>((resolve) => setTimeout(resolve, 20));
  });
export const audio = () => document.querySelector('audio')!;
export const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === label || b.getAttribute('aria-label') === label,
  );
export const press = async (label: string) => {
  act(() => button(label)!.click());
  await settle();
};
export const isFailedShown = () => document.body.textContent!.includes(FAILED);
/** What the phones and the TV are told (built from the scoring loop's reports). */
export const reportedPlaying = () => onPlaybackUpdate.mock.lastCall![0].isPlaying;

export const startSong = async (props: Partial<MelodiqSessionProps> = {}) => {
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

export const endSong = () => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  env.queue = [];
  env.media.vocalsSrc = null;
  onExit.mockClear();
  onPlaybackUpdate.mockClear();
};

export { env };
