// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeMedia } from '../../../lib/companion/testing/fakeMedia';
import type { Song } from '../db';
import { songVocals } from '../logic/songVocals';
import { START_WINDOW_MS } from './logic/askedPlayback';
import { song } from './testing/singerQuestionFixtures';
import {
  audio,
  button,
  endSong,
  env,
  press,
  reportedPlaying,
  settle,
  startSong,
} from './testing/songAudioHarness';

// Sheet music comes from the companion server, after the song's audio is known
vi.mock('../logic/scoreVocals', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadScoreVocals: async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return songVocals({ txtContent: song.txtContent });
  },
}));

const PLAY_PAUSE = 'melodiq.play_pause';

/** What the button on the stage shows. */
const stageShows = () =>
  button(PLAY_PAUSE)!.querySelector('[data-testid="PauseRoundedIcon"]') ? 'playing' : 'paused';

describe('a song the browser pauses or plays by itself (#2505)', () => {
  let media: ReturnType<typeof fakeMedia>;
  let now = 0;
  /** The browser stops the sound: another player took over, a media key, a headset gone. */
  const browserPauses = async () => {
    act(() => audio().pause());
    await settle();
  };
  const browserPlays = async () => {
    act(() => void audio().play());
    await settle();
  };
  const startAndPlay = async (played: Song = song) => {
    await startSong({ song: played });
    act(() => media.receive(audio(), 4));
    await settle();
  };
  const pass = (ms: number) => {
    now += ms;
  };

  beforeEach(() => {
    now = 100_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    media = fakeMedia();
  });
  afterEach(() => {
    endSong();
    vi.restoreAllMocks();
  });

  it('shows the pause on the stage as in the mini player, and one tap plays on', async () => {
    await startAndPlay();
    expect(stageShows()).toBe('playing');
    pass(START_WINDOW_MS);
    await browserPauses();
    expect(reportedPlaying()).toBe(false);
    expect(stageShows()).toBe('paused');
    expect(env.wakeLock).toBe(false);

    await press(PLAY_PAUSE);
    expect(reportedPlaying()).toBe(true);
    expect(stageShows()).toBe('playing');
  });

  it('follows the browser also in a song whose notes load after its audio', async () => {
    const fromSheetMusic = { ...song, txtContent: undefined, scores: [{ file: 's.musicxml' }] };
    await startAndPlay(fromSheetMusic as Song);
    expect(stageShows()).toBe('playing');
    pass(START_WINDOW_MS);
    await browserPauses();
    expect(reportedPlaying()).toBe(false);
    expect(stageShows()).toBe('paused');
  });

  it('plays on once when the song was stopped right after its start', async () => {
    await startAndPlay();
    pass(1000);
    await browserPauses();
    expect(reportedPlaying()).toBe(true);
    expect(stageShows()).toBe('playing');

    // Whoever stops it again means it
    pass(1000);
    await browserPauses();
    expect(reportedPlaying()).toBe(false);
    expect(stageShows()).toBe('paused');
  });

  it('stays paused when the host pauses right after the start', async () => {
    await startAndPlay();
    pass(1000);
    await press(PLAY_PAUSE);
    expect(reportedPlaying()).toBe(false);
    expect(stageShows()).toBe('paused');
  });

  it('follows the browser when it plays the paused song again', async () => {
    await startAndPlay();
    await press(PLAY_PAUSE);
    await browserPlays();
    expect(reportedPlaying()).toBe(true);
    expect(stageShows()).toBe('playing');
    await press(PLAY_PAUSE);
    expect(audio().paused).toBe(true);
  });

  it('does not count as playing when it was stopped while the vocals still loaded', async () => {
    env.media.vocalsSrc = 'https://server/vocals.mp3';
    await startSong();
    act(() => media.receive(audio(), 4));
    pass(START_WINDOW_MS);
    await browserPauses();
    act(() => media.receive(document.querySelectorAll('audio')[1], 4));
    await settle();
    expect(audio().paused).toBe(true);
    expect(stageShows()).toBe('paused');
  });
});
