// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { ThemeProvider } from '@mui/material/styles';
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appTheme } from '../../../lib/theme';
import db from '../db';
import { SettingsProvider } from '../hooks/SettingsContext';
import { SESSION_RESULTS_EVENT } from '../logic/tvSessionResults';
import { MelodiqSession, type MelodiqSessionHandle } from './MelodiqSession';
import { song } from './testing/singerQuestionFixtures';

vi.mock('react-i18next', async (importOriginal) => {
  const t = (key: string) => key;
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t, i18n: {} }) };
});
const env = vi.hoisted(() => ({
  rtc: { manager: null, activePeers: [], activeTrackerUrls: [] },
  media: { audioSrc: 'https://server/song.mp3', videoSrc: null, vocalsSrc: null },
}));
vi.mock('../audio/webRTCContextCore', () => ({ useWebRTC: () => env.rtc }));
vi.mock('../hooks/queueContext', () => ({ useQueue: () => ({ queue: [] }) }));
vi.mock('./hooks/useMediaLoaders', () => ({ useMediaLoaders: () => env.media }));
vi.mock('./logic/audioResume', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  waitForCanPlay: async () => {},
}));
vi.mock('./ScoreBoardQrCode', () => ({ ScoreBoardQrCode: () => null }));
// Canvas and layout have no meaning in happy-dom
vi.mock('./components/SessionLyricsVisualizer', () => ({ SessionLyricsVisualizer: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** One note, sung from 0 to 0.5 s, a second one from 2 to 2.5 s. */
const SONG = { ...song, txtContent: '#BPM:120\n#GAP:0\n: 0 4 0 La\n: 16 4 0 La\nE\n' };
const RESUME = 'melodiq.scoreboard.resume';

let root: Root;
let session: React.RefObject<MelodiqSessionHandle | null>;
const onTvResults = vi.fn();
const settle = (ms = 60) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const moveTo = async (seconds: number) => {
  document.querySelector('audio')!.currentTime = seconds;
  await settle();
};
const next = () => {
  let isHandled = false;
  act(() => {
    isHandled = session.current!.handleNext();
  });
  return isHandled;
};
const board = () => document.body.textContent!;

beforeEach(async () => {
  let paused = true;
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
    paused = true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {
    paused = false;
  });
  window.addEventListener(SESSION_RESULTS_EVENT, onTvResults);
  await db.scores.clear();
  session = createRef();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  // The bot hits every note, so the real scoring gives it points
  act(() =>
    root.render(
      <ThemeProvider theme={appTheme} storageManager={null}>
        <SettingsProvider>
          <MelodiqSession
            ref={session}
            song={SONG}
            onExit={() => {}}
            hasTv
            activeSessionOverride={[{ profileId: 'BOT', deviceId: 'BOT' }]}
          />
        </SettingsProvider>
      </ThemeProvider>,
    ),
  );
  await settle();
  await moveTo(0.2);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  window.removeEventListener(SESSION_RESULTS_EVENT, onTvResults);
  onTvResults.mockClear();
  vi.restoreAllMocks();
});

describe('"Next" during a song (#1469)', () => {
  it('stores the score and sends the results to the TV once the last note has passed', async () => {
    await moveTo(3);
    expect(next()).toBe(true);
    await settle();

    const [entry, ...others] = await db.scores.toArray();
    expect(entry).toMatchObject({ songId: 's1', profileId: 'BOT' });
    expect(entry.score).toBeGreaterThan(0);
    expect(others).toEqual([]);
    expect(onTvResults).toHaveBeenCalled();
    expect(session.current!.isFinished).toBe(true);
    expect(session.current!.isPlaying).toBe(false);
    expect(document.querySelector('audio')).toBeNull();
    expect(board()).toContain('melodiq.scoreboard.session_results');
    // The next "next" goes on with the queue
    expect(next()).toBe(false);
  });

  it('stores the score once when "next" comes twice while it is being saved', async () => {
    await moveTo(3);
    expect(next()).toBe(true);
    expect(next()).toBe(true);
    await settle();
    expect(await db.scores.count()).toBe(1);
  });

  it('stores nothing before the last note and can go on', async () => {
    await moveTo(1);
    expect(next()).toBe(true);
    await settle();
    expect(session.current!.isPausedForScore).toBe(true);
    expect(board()).toContain(RESUME);
    expect(next()).toBe(false);
    expect(await db.scores.count()).toBe(0);
    expect(onTvResults).not.toHaveBeenCalled();
  });

  it('stores the score once when the song is resumed and then left in the outro', async () => {
    await moveTo(1);
    next();
    act(() => session.current!.resumeFromScore());
    await moveTo(3);
    next();
    await settle();
    expect(await db.scores.count()).toBe(1);
  });
});
