import { describe, expect, it } from 'vitest';
import { applyMarkerEvent, type MarkerEvent } from './roomMarkers';

describe('applyMarkerEvent with a sender clock ahead of this device', () => {
  it('does not let a far-future marker block later markers', () => {
    const now = 1_000_000;
    const skewed: MarkerEvent = {
      type: 'marker',
      to: 'me',
      target: 'a',
      by: 'x',
      at: now + 600_000,
    };
    const first = applyMarkerEvent(null, skewed, 'me', now);
    const real: MarkerEvent = { type: 'marker', to: 'me', target: 'b', by: 'y', at: now + 1000 };
    const next = applyMarkerEvent(first, real, 'me', now + 1000);
    expect(next?.target).toBe('b');
  });
});
