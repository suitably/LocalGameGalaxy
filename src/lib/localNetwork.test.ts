import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerLocalNetworkPrompt, needsLocalNetworkPrompt } from './localNetwork';
import { storage, STORAGE_KEYS } from './storage';

const { native, status, request } = vi.hoisted(() => ({
  native: { value: true },
  status: vi.fn(),
  request: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.value },
  registerPlugin: () => ({ status, request }),
}));

describe('local network permission', () => {
  beforeEach(() => {
    native.value = true;
    storage.remove(STORAGE_KEYS.LOCAL_NETWORK_PROMPTED);
    status.mockReset().mockResolvedValue({ state: 'prompt' });
    request.mockReset().mockResolvedValue({ state: 'granted' });
  });

  it('asks while Android has not decided yet', async () => {
    expect(await needsLocalNetworkPrompt()).toBe(true);
  });

  it('does not ask in a browser, when granted or denied, or without the plugin', async () => {
    native.value = false;
    expect(await needsLocalNetworkPrompt()).toBe(false);
    native.value = true;
    for (const state of ['granted', 'denied']) {
      status.mockResolvedValue({ state });
      expect(await needsLocalNetworkPrompt()).toBe(false);
    }
    status.mockRejectedValue(new Error('not implemented'));
    expect(await needsLocalNetworkPrompt()).toBe(false);
  });

  it('requests the permission only when allowed and asks only once', async () => {
    await answerLocalNetworkPrompt(false);
    expect(request).not.toHaveBeenCalled();
    expect(await needsLocalNetworkPrompt()).toBe(false);
    await answerLocalNetworkPrompt(true);
    expect(request).toHaveBeenCalledOnce();
  });
});
