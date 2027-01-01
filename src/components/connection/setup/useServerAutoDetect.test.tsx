// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getHelperToken,
  getHelperUrl,
  setHelperToken,
  setHelperUrl,
} from '../../../lib/companion/companionSettings';
import { probeServer } from '../../../lib/companion/serverProbe';
import { useServerAutoDetect } from './useServerAutoDetect';

const save = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/saveFile', () => ({ saveTextFile: save }));
vi.mock('../../../lib/companion/serverProbe', () => ({ probeServer: vi.fn() }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let wizard: ReturnType<typeof useServerAutoDetect>;
function Host() {
  const result = useServerAutoDetect();
  useEffect(() => {
    wizard = result;
  });
  return null;
}

describe('useServerAutoDetect', () => {
  let root: Root;
  const open = () => act(async () => root.render(<Host />));

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    save.mockReset().mockResolvedValue(true);
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.mocked(probeServer).mockReset();
  });

  it('stores no token by being opened or asked for a new one', async () => {
    await open();
    await act(async () => wizard.regenerateToken());
    expect(getHelperToken()).toBe('');
  });

  it('shows a short stored token and leaves it alone', async () => {
    setHelperToken('abc');
    await open();
    expect(wizard.token).toBe('abc');
    await act(async () => wizard.regenerateToken());
    expect(getHelperToken()).toBe('abc');
  });

  it('keeps the draft for the next time the wizard is opened', async () => {
    await open();
    const first = wizard.token;
    act(() => root.unmount());
    root = createRoot(document.createElement('div'));
    await open();
    expect(wizard.token).toBe(first);
  });

  it('connects with the downloaded config on a device without a server', async () => {
    await open();
    await act(async () => wizard.downloadConfigFile());
    expect(getHelperToken()).toBe(wizard.token);
    expect(getHelperUrl()).toBe('http://localhost:3000');
  });

  it('does not connect when the config was not saved (#2558)', async () => {
    await open();
    save.mockResolvedValue(false);
    await act(async () => wizard.downloadConfigFile());
    save.mockRejectedValue(new Error('No app'));
    await act(async () => wizard.downloadConfigFile());
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[0][0]).toBe('config.json');
    expect(JSON.parse(save.mock.calls[0][1])).toMatchObject({ token: wizard.token });
    expect(getHelperToken()).toBe('');
  });

  it('asks before the downloaded config replaces a working server', async () => {
    setHelperUrl('https://home.example');
    setHelperToken('working-token');
    vi.mocked(probeServer).mockResolvedValue({ status: 'connected', songs: 1 });
    await open();
    await act(async () => wizard.downloadConfigFile());
    expect(wizard.replace.replacing).toBe('https://home.example');
    expect(getHelperUrl()).toBe('https://home.example');

    await act(async () => wizard.replace.accept());
    expect(getHelperUrl()).toBe('http://localhost:3000');
  });
});
