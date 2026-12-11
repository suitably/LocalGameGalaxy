import { describe, expect, it } from 'vitest';
import { clampMicLatency, MIC_LATENCY_MAX_MS, MIC_LATENCY_MIN_MS } from './micLatency';

describe('clampMicLatency', () => {
  it('rounds and keeps values inside the slider range', () => {
    expect(clampMicLatency(80.4)).toBe(80);
    expect(clampMicLatency(-250)).toBe(MIC_LATENCY_MIN_MS);
    expect(clampMicLatency(9000)).toBe(MIC_LATENCY_MAX_MS);
  });
});
