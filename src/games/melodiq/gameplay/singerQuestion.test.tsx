// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushAsync } from '../../../lib/testing/flushAsync';
import { RouteActiveContext } from '../../../context/routeActiveContext';
import { sessionStorageSafe, storage, STORAGE_KEYS } from '../../../lib/storage';
import { SettingsProvider } from '../hooks/SettingsContext';
import { PROFILE, seen } from './testing/singerQuestionFixtures';
import { SingerQuestionHost } from './testing/SingerQuestionHost';

vi.mock('react-i18next', async (importOriginal) => {
  const t = (key: string) => key;
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t, i18n: {} }) };
});
const rtc = vi.hoisted(() => ({ manager: null, activePeers: [], activeTrackerUrls: [] }));
vi.mock('../audio/webRTCContextCore', () => ({ useWebRTC: () => rtc }));
vi.mock('../hooks/useMelodiqRoomTransport', () => ({
  MELODIQ_GAME_KEY: 'melodiq',
  useMelodiqRoomTransport: () => null,
}));
vi.mock('../hooks/queueContext', () => ({ useQueue: () => ({ queue: [] }) }));
vi.mock('./hooks/useMediaLoaders', () => ({
  useMediaLoaders: () => ({ audioSrc: 'https://server/song.mp3', videoSrc: null, vocalsSrc: null }),
}));
vi.mock('./logic/audioResume', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  waitForCanPlay: async () => {},
}));
vi.mock('./ScoreBoardQrCode', () => ({ ScoreBoardQrCode: () => null }));
// Canvas and layout have no meaning in happy-dom
vi.mock('./components/SessionLyricsVisualizer', () => ({ SessionLyricsVisualizer: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const play = vi.fn(async function (this: HTMLMediaElement) {});
const getUserMedia = vi.fn();
let root: Root;
const settle = () => act(flushAsync);
const dialog = () => document.querySelector('[role="dialog"]');
const button = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="button"]')].find(
    (b) => b.textContent === label,
  );
const tap = async (label: string) => {
  act(() => button(label)!.click());
  await settle();
};
const render = async (routeActive: boolean) => {
  act(() =>
    root.render(
      <RouteActiveContext.Provider value={routeActive}>
        <SettingsProvider>
          <SingerQuestionHost />
        </SettingsProvider>
      </RouteActiveContext.Provider>,
    ),
  );
  await settle();
};
const startSong = async (routeActive = true) => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await render(routeActive);
};
const slots = () => storage.getJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, []);

beforeEach(() => {
  storage.setJson(STORAGE_KEYS.PROFILES, [PROFILE]);
  storage.remove(STORAGE_KEYS.MELODIQ_MIC_SLOTS);
  sessionStorageSafe.remove(STORAGE_KEYS.MELODIQ_LYRICS_ONLY);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
  const track = { stop: () => {}, getSettings: () => ({ deviceId: 'mic' }) };
  getUserMedia.mockResolvedValue({ getAudioTracks: () => [track], getTracks: () => [track] });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia,
      enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'mic', label: 'Mic' }],
    },
  });
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  play.mockClear();
});

const LYRICS = 'melodiq.singer_question.lyrics_only';
const MIC = 'melodiq.singer_question.this_device';
const PHONES = 'common.a11y.connect_phones';
const CHIP = 'melodiq.singer_question.no_singer';

describe('a song nobody would be scored in (#1285)', () => {
  it('waits and asks who sings instead of running without a word', async () => {
    await startSong();
    expect(dialog()).not.toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it("starts with this device's microphone switched on and the first singer on stage", async () => {
    await startSong();
    await tap(MIC);
    expect(slots()).toEqual(['mic']);
    expect(play).toHaveBeenCalled();
    expect(button(CHIP)).toBeUndefined();
  });

  it('says so and keeps waiting when the browser does not allow the microphone', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await startSong();
    await tap(MIC);
    expect(dialog()?.textContent).toContain('melodiq.singer_question.mic_denied');
    expect(slots()).toEqual([]);
    expect(play).not.toHaveBeenCalled();
  });

  it('plays the lyrics on request, offers the choice on stage and does not ask at the next song', async () => {
    await startSong();
    await tap(LYRICS);
    expect(play).toHaveBeenCalled();
    expect(button(CHIP)).toBeDefined();

    act(() => root.unmount());
    play.mockClear();
    await startSong();
    expect(play).toHaveBeenCalled();
    await tap(CHIP);
    expect(dialog()?.textContent).toContain('melodiq.singer_question.title');
  });

  it('waits on the invite and goes on with the first phone that sings along', async () => {
    await startSong();
    await tap(PHONES);
    expect(seen.view).toBe('Connection');
    expect(play).not.toHaveBeenCalled();

    act(() => seen.phoneSings());
    await settle();
    expect(seen.view).toBe('Session');
    expect(play).toHaveBeenCalled();
  });

  it('leads back from the invite to the song, not to the library, and asks again', async () => {
    await startSong();
    await tap(PHONES);
    act(() => seen.leaveInvite());
    await settle();
    expect(seen.view).toBe('Session');
    expect(dialog()).not.toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it('stays in the library when the song ended behind the invite', async () => {
    await startSong();
    await tap(PHONES);
    act(() => seen.endSong());
    await settle();
    expect(seen.view).toBe('Home');
  });

  it('never opens over another page: the question waits for the way back', async () => {
    await startSong();
    await render(false);
    // After the closing transition
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 400)));
    expect(dialog()).toBeNull();
    expect(play).not.toHaveBeenCalled();
    await render(true);
    expect(dialog()).not.toBeNull();
  });

  it('plays a song that starts while Melodiq is behind another page', async () => {
    await startSong(false);
    expect(dialog()).toBeNull();
    expect(play).toHaveBeenCalled();
    await render(true);
    expect(button(CHIP)).toBeDefined();
  });

  it('says at the end that nobody was scored; a microphone then counts from the next song', async () => {
    await startSong();
    await tap(LYRICS);
    await act(async () => {
      document.querySelector('audio')!.dispatchEvent(new Event('ended'));
    });
    await settle();
    expect(document.body.textContent).toContain('melodiq.singer_question.nobody_scored');

    await tap('melodiq.singer_question.choose_singer');
    await tap(MIC);
    expect(slots()).toEqual(['mic']);
    // Nobody gets a row with 0 points for a song that is over
    expect(document.body.textContent).toContain('melodiq.scoreboard.song_finished');
    expect(button('melodiq.singer_question.choose_singer')).toBeUndefined();
  });

  it('asks nobody when a singer has a microphone', async () => {
    storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, ['mic']);
    await startSong();
    expect(dialog()).toBeNull();
    expect(play).toHaveBeenCalled();
  });
});
