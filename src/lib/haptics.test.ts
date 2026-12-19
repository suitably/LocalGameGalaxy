import { afterEach, describe, expect, it, vi } from 'vitest';
import { vibrate } from './haptics';

describe('vibrate', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls navigator.vibrate with the pattern when available', () => {
    const spy = vi.fn(() => true);
    vi.stubGlobal('navigator', { vibrate: spy });

    vibrate(40);
    vibrate([10, 20, 10]);

    expect(spy).toHaveBeenNthCalledWith(1, 40);
    expect(spy).toHaveBeenNthCalledWith(2, [10, 20, 10]);
  });

  it('does nothing when navigator.vibrate is missing', () => {
    vi.stubGlobal('navigator', {});

    expect(() => vibrate(25)).not.toThrow();
  });

  it('does nothing when navigator is missing', () => {
    vi.stubGlobal('navigator', undefined);

    expect(() => vibrate(25)).not.toThrow();
  });

  it('swallows errors thrown by vibrate (no user activation)', () => {
    vi.stubGlobal('navigator', {
      vibrate: () => {
        throw new Error('NotAllowedError');
      },
    });

    expect(() => vibrate(15)).not.toThrow();
  });
});
