import type { MicrophoneManager } from '../MicrophoneManager';
import { detectBeep, type BeepSample } from './detectBeep';
import { scheduleBeep } from './scheduleBeep';

export interface LocalBeepSampler {
  /** Plays one beep on this device and measures when `mic` hears it. */
  measureOneSample: (mic: MicrophoneManager, threshold: number) => Promise<BeepSample>;
  /** Closes the audio context the sampler opened. */
  dispose: () => void;
}

/** `measureOneSample` for `LatencyCalibratorPanel` when the beep sounds on the measuring device. */
export function createLocalBeepSampler(): LocalBeepSampler {
  let ctx: AudioContext | null = null;

  return {
    measureOneSample: async (mic, threshold) => {
      if (!ctx || ctx.state === 'closed') ctx = new AudioContext();
      if (ctx.state === 'suspended') await ctx.resume();
      const sample = detectBeep(mic, threshold, {
        startDelayMs: 0,
        // Ignore the instant spike of the speaker starting up
        minElapsedMs: 15,
        latencyOffsetMs: 0,
      });
      scheduleBeep(ctx, {
        type: 'sine',
        frequencyHz: 880,
        durationSec: 0.05,
        peakGain: 0.7,
        envelope: 'ramp',
        rampSec: 0.01,
      });
      return sample;
    },
    dispose: () => {
      if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
      ctx = null;
    },
  };
}
