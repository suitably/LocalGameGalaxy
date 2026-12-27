// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { melodiqFetchDirect } from './melodiqFetch';

describe('melodiqFetchDirect', () => {
  afterEach(() => vi.unstubAllGlobals());

  // the host passes on what a phone asks for, with the host's token
  it('refuses anything but a server path', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(melodiqFetchDirect('https://elsewhere.example/x')).rejects.toThrow('server path');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
