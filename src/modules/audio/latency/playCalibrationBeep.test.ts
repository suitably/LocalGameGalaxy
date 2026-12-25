import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beepDelayMs, playCalibrationBeep, REMOTE_BEEP_LEAD_MS } from './playCalibrationBeep';

const LEAD = REMOTE_BEEP_LEAD_MS;

describe('beepDelayMs', () => {
  it('takes the way of the command and the time since its arrival off the lead', () => {
    expect(beepDelayMs(null, 0)).toBe(LEAD);
    expect(beepDelayMs(60, 0)).toBe(LEAD - 30);
    expect(beepDelayMs(60, 100)).toBe(LEAD - 130);
  });

  it('gives no delay when the moment has passed', () => {
    expect(beepDelayMs(0, LEAD + 1)).toBeNull();
  });
});

describe('playCalibrationBeep', () => {
  let now = 0;
  let resumeMs = 0;
  const starts: number[] = [];
  const contexts: FakeContext[] = [];

  class FakeContext {
    state = 'suspended';
    destination = {};
    constructor() {
      contexts.push(this);
    }
    get currentTime() {
      return now / 1000;
    }
    resume = async () => {
      now += resumeMs;
      this.state = 'running';
    };
    close = async () => void (this.state = 'closed');
    createOscillator = () => ({
      frequency: { setValueAtTime: () => {} },
      connect: () => {},
      start: (at: number) => void starts.push(at * 1000),
      stop: () => {},
    });
    createGain = () => ({ gain: { setValueAtTime: () => {} }, connect: () => {} });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', FakeContext);
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    now = 1000;
    starts.length = 0;
    contexts.length = 0;
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sounds one lead after the phone sent the command, however long the audio takes', async () => {
    // sent at 970 (30 ms on the way), the context needs 120 ms
    resumeMs = 120;
    await playCalibrationBeep(60);
    expect(starts[0]).toBeCloseTo(970 + LEAD);

    // the next beep finds the context running
    now = 3000;
    await playCalibrationBeep(60);
    expect(starts[1]).toBeCloseTo(2970 + LEAD);
    expect(contexts).toHaveLength(1);
  });

  it('stays silent when the audio starts too late', async () => {
    resumeMs = LEAD + 50;
    await playCalibrationBeep(null);
    expect(starts).toEqual([]);
  });

  it('closes the context once the calibration is over', async () => {
    resumeMs = 0;
    await playCalibrationBeep(null);
    vi.runAllTimers();
    expect(contexts[0].state).toBe('closed');
  });
});
