import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ value: false }));
const isTelevision = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.value },
  registerPlugin: () => ({ isTelevision }),
}));

import { isTvDevice } from './tvDevice';

describe('isTvDevice', () => {
  beforeEach(() => {
    isTelevision.mockReset();
  });

  it('is false in a browser without asking the plugin', async () => {
    native.value = false;
    expect(await isTvDevice()).toBe(false);
    expect(isTelevision).not.toHaveBeenCalled();
  });

  it('returns the answer of the native plugin', async () => {
    native.value = true;
    isTelevision.mockResolvedValue({ television: true });
    expect(await isTvDevice()).toBe(true);
    isTelevision.mockResolvedValue({ television: false });
    expect(await isTvDevice()).toBe(false);
  });

  it('is false when the app has no plugin', async () => {
    native.value = true;
    isTelevision.mockRejectedValue(new Error('not implemented'));
    expect(await isTvDevice()).toBe(false);
  });
});
