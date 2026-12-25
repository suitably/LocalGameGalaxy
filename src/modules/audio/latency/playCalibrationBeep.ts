import { scheduleBeep } from './scheduleBeep';

/**
 * How long after the phone asks for the calibration beep it sounds. Long enough for the command's
 * way to the host and the start of an audio context, so neither ends up in the measured latency.
 * The phone subtracts it (`latencyOffsetMs`), the host keeps to it (`beepDelayMs`).
 */
export const REMOTE_BEEP_LEAD_MS = 400;

/** The context stays open between the beeps of one calibration. */
const CONTEXT_IDLE_MS = 5000;

/**
 * What is left of the lead on the host: minus the command's way here (half the round trip) and
 * the time since it arrived. Null when the moment has passed: no beep beats a late one, which
 * would count as latency.
 */
export function beepDelayMs(rttMs: number | null, sinceArrivalMs: number): number | null {
  const delay = REMOTE_BEEP_LEAD_MS - (rttMs ?? 0) / 2 - sinceArrivalMs;
  return delay >= 0 ? delay : null;
}

let sharedContext: AudioContext | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

function openContext(): AudioContext {
  if (!sharedContext || sharedContext.state === 'closed') sharedContext = new AudioContext();
  const ctx = sharedContext;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    sharedContext = null;
    ctx.close().catch(() => {});
  }, CONTEXT_IDLE_MS);
  return ctx;
}

/**
 * Plays the beep of a phone's latency calibration `REMOTE_BEEP_LEAD_MS` after the phone sent the
 * command. `rttMs` is the measured round trip to that phone.
 */
export async function playCalibrationBeep(rttMs: number | null): Promise<void> {
  const arrivedAt = performance.now();
  const ctx = openContext();
  if (ctx.state === 'suspended') await ctx.resume();
  const delayMs = beepDelayMs(rttMs, performance.now() - arrivedAt);
  if (delayMs === null) return;
  scheduleBeep(ctx, {
    type: 'sine',
    frequencyHz: 880,
    startTime: ctx.currentTime + delayMs / 1000,
    durationSec: 0.15,
    peakGain: 1,
    envelope: 'step',
  });
}
