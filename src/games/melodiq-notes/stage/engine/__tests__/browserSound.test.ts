import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserStageSound } from '../browserSound';

const play = vi.hoisted(() => vi.fn((..._args: unknown[]) => ({ stop: vi.fn() })));
vi.mock('../../../../../modules/audio/synth', () => ({
  SoundfontPlayer: class {
    play = play;
  },
  getStoredSoundConfig: () => ({ provider: 'synth' }),
  resolveSoundfontName: () => 'piano',
}));

const node = () => ({ gain: { value: 1 }, connect: () => undefined });
class FakeContext {
  sampleRate = 8;
  createGain = node;
  createDynamicsCompressor = node;
  createBuffer = () => ({ getChannelData: () => new Float32Array(8) });
}

describe('voices of the stage synth (#1631)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { AudioContext: FakeContext });
    play.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('frees the voice of a long note once it is cut off, not after its written length', () => {
    const sound = new BrowserStageSound();
    for (let i = 0; i < 60; i++) sound.playNote('keyboard', 60, 30, 1);
    const full = play.mock.calls.length;
    expect(full).toBeLessThan(60); // the limit holds while they sound
    vi.advanceTimersByTime(3300); // cut off after 3 s
    sound.playNote('keyboard', 62, 0.5, 1);
    expect(play).toHaveBeenCalledTimes(full + 1);
  });

  it('keeps the voice of a short note only as long as it sounds', () => {
    const sound = new BrowserStageSound();
    for (let i = 0; i < 60; i++) sound.playNote('keyboard', 60, 0.5, 1);
    const full = play.mock.calls.length;
    vi.advanceTimersByTime(800);
    sound.playNote('keyboard', 62, 0.5, 1);
    expect(play).toHaveBeenCalledTimes(full + 1);
  });
});
