import { describe, expect, it } from 'vitest';
import { DEFAULT_INPUT_DEVICE, pickInputDevice } from './pickInputDevice';

describe('pickInputDevice', () => {
  it('keeps a preferred device that is listed', () => {
    expect(pickInputDevice(['a', 'b'], 'b')).toBe('b');
  });
  it('falls back to the system default when the device is missing', () => {
    expect(pickInputDevice(['a'], 'gone')).toBe(DEFAULT_INPUT_DEVICE);
  });
  it('falls back to the system default without a preference', () => {
    expect(pickInputDevice(['a'], '')).toBe(DEFAULT_INPUT_DEVICE);
    expect(pickInputDevice(['a'], undefined)).toBe(DEFAULT_INPUT_DEVICE);
    expect(pickInputDevice([], 'a')).toBe(DEFAULT_INPUT_DEVICE);
  });
});
