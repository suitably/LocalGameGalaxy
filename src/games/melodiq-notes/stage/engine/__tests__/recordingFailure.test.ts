// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../../../lib/companion/companionRequest';
import { fakeMedia } from '../../../../../lib/companion/testing/fakeMedia';
import { createElementRecording } from '../browserRecording';
import { StageEngine } from '../StageEngine';
import { song } from './fixtures';

const FRAME = 0.05;
let media: ReturnType<typeof fakeMedia>;
let engine: StageEngine;
let el: HTMLAudioElement;
/** The stage runs for `sec` seconds; promises settle between the frames. */
const run = async (sec: number) => {
  for (let t = 0; t < sec; t += FRAME) {
    engine.tick(FRAME);
    await vi.advanceTimersByTimeAsync(FRAME * 1000);
  }
};
const LIMIT = SILENCE_LIMIT_MS / 1000;

beforeEach(() => {
  vi.useFakeTimers();
  media = fakeMedia();
  engine = new StageEngine();
  engine.loadSong(song());
  engine.setMode('perform');
  const recording = createElementRecording('https://server/song.mp3', song(), null, 0);
  el = recording.element;
  engine.setRecording(recording);
  engine.start();
});
afterEach(() => {
  engine.reset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a recording that does not come (#2307)', () => {
  it('pauses the stage and says so once the server was silent for 20 s', async () => {
    await run(LIMIT / 2);
    expect(engine).toMatchObject({ state: 'playing', recordingFailed: false });
    await run(LIMIT);
    expect(engine).toMatchObject({ state: 'paused', recordingFailed: true });
    expect(el.paused).toBe(true);
  });

  it('loads it again when the stage goes on', async () => {
    await run(LIMIT * 1.5);
    engine.start();
    await run(1);
    expect(media.load).toHaveBeenCalledTimes(1);
    media.receive(el, 4);
    await run(1);
    expect(engine).toMatchObject({ state: 'playing', recordingFailed: false });
    expect(el.paused).toBe(false);
  });

  it('says so too when the recording cannot be loaded, without asking on every frame', async () => {
    await run(3);
    media.refuse(el);
    await run(1);
    expect(engine).toMatchObject({ state: 'paused', recordingFailed: true });
    expect(media.load).not.toHaveBeenCalled();
  });

  it('loads it at the start when it failed before', async () => {
    engine.pause();
    media.refuse(el);
    expect(engine.recordingFailed).toBe(false);
    engine.start();
    await run(3);
    expect(media.load).toHaveBeenCalledTimes(1);
  });

  it('goes on without a recording that is turned off, until it is turned on again', async () => {
    engine.setRecordingAudible(false);
    await run(LIMIT + 4);
    const { beat } = engine;
    await run(1);
    expect(engine.state).toBe('playing');
    expect(engine.beat).toBeGreaterThan(beat + 1);
    expect(media.load).not.toHaveBeenCalled();

    engine.setRecordingAudible(true);
    await run(1);
    expect(media.load).toHaveBeenCalledTimes(1);
  });

  it('goes on at once without the failed recording when it is turned off on the pause card', async () => {
    await run(LIMIT * 1.5);
    expect(engine.recordingFailed).toBe(true);
    engine.setRecordingAudible(false);
    engine.start();
    const { beat } = engine;
    await run(2);
    expect(engine).toMatchObject({ state: 'playing', recordingFailed: false });
    expect(engine.beat).toBeGreaterThan(beat + 2);
    expect(media.load).not.toHaveBeenCalled();

    engine.setRecordingAudible(true);
    await run(1);
    expect(media.load).toHaveBeenCalledTimes(1);
  });
});
