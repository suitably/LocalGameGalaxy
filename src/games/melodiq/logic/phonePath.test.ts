import { describe, expect, it } from 'vitest';
import {
  initialPhonePath,
  isInStarGrace,
  isPhoneConnected,
  phonePathReducer,
  type PhonePathEvent,
} from './phonePath';

const after = (expectsStar: boolean, ...events: PhonePathEvent[]) =>
  events.reduce(phonePathReducer, initialPhonePath(expectsStar));

describe('phone path', () => {
  it('uses the tracker at once when no star is expected', () => {
    const path = after(false);
    expect(path.trackerWanted).toBe(true);
    expect(isInStarGrace(path)).toBe(false);
  });

  it('waits for an expected star, then tries the tracker as well', () => {
    expect(isInStarGrace(after(true))).toBe(true);
    expect(after(true, 'grace-over')).toEqual({ starConnected: false, trackerWanted: true });
  });

  it('returns to the star when it connects while the tracker is in use', () => {
    const path = after(true, 'grace-over', 'star-connected');
    expect(path).toEqual({ starConnected: true, trackerWanted: false });
    expect(isPhoneConnected(path, true)).toBe(false); // the tracker connection is closing
    expect(isPhoneConnected(path, false)).toBe(true);
  });

  it('gives a lost star the same time again before the tracker', () => {
    const lost = after(true, 'star-connected', 'star-lost');
    expect(isInStarGrace(lost)).toBe(true);
    expect(phonePathReducer(lost, 'grace-over').trackerWanted).toBe(true);
  });

  it('ignores a late timer once the star is connected, and a loss without a star', () => {
    expect(after(true, 'star-connected', 'grace-over').trackerWanted).toBe(false);
    expect(after(false, 'star-lost')).toEqual({ starConnected: false, trackerWanted: true });
  });

  it('is connected over the tracker alone', () => {
    expect(isPhoneConnected(after(false), true)).toBe(true);
    expect(isPhoneConnected(after(false), false)).toBe(false);
  });
});
