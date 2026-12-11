/** Range of the host's global microphone latency setting (ms), shared by slider and calibrator. */
export const MIC_LATENCY_MIN_MS = -100;
export const MIC_LATENCY_MAX_MS = 500;

/** Rounds a measured latency into the range the settings slider allows. */
export const clampMicLatency = (ms: number): number =>
  Math.min(MIC_LATENCY_MAX_MS, Math.max(MIC_LATENCY_MIN_MS, Math.round(ms)));
