import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPIED_FEEDBACK_MS, copyText, createCopyController } from './useCopyToClipboard';

describe('useCopyToClipboard core', () => {
  let writeText: ReturnType<typeof vi.fn>;
  let states: boolean[];

  beforeEach(() => {
    vi.useFakeTimers();
    writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    states = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('writes text, flags copied and resets after the feedback time', async () => {
    const c = createCopyController((v) => states.push(v), COPIED_FEEDBACK_MS);
    expect(await c.copy('hello')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
    expect(states).toEqual([true]);
    vi.advanceTimersByTime(COPIED_FEEDBACK_MS);
    expect(states).toEqual([true, false]);
  });

  it('restarts the timer on re-copy', async () => {
    const c = createCopyController((v) => states.push(v), 1000);
    await c.copy('a');
    vi.advanceTimersByTime(800);
    await c.copy('b');
    vi.advanceTimersByTime(800);
    expect(states).toEqual([true, true]);
    vi.advanceTimersByTime(200);
    expect(states).toEqual([true, true, false]);
  });

  it('returns false without throwing when the write is rejected', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    const c = createCopyController((v) => states.push(v), 1000);
    expect(await c.copy('x')).toBe(false);
    expect(states).toEqual([]);
  });

  it('returns false when the Clipboard API is unavailable', async () => {
    vi.stubGlobal('navigator', {});
    expect(await copyText('x')).toBe(false);
  });

  it('clears the timer on dispose', async () => {
    const c = createCopyController((v) => states.push(v), 1000);
    await c.copy('x');
    c.dispose();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(states).toEqual([true]);
  });
});
