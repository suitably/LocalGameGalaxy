// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { melodiqFetch } from '../api/melodiqFetch';
import { useDownloads } from './useDownloads';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function Host() {
  useDownloads(1000);
  return null;
}

describe('useDownloads polling', () => {
  let root: Root;
  const poll = async (ms: number) => {
    await act(async () => root.render(<Host />));
    await act(() => vi.advanceTimersByTimeAsync(ms));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.mocked(melodiqFetch).mockReset();
  });

  it.each([401, 403])('stops after a %i', async (status) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(melodiqFetch).mockRejectedValue(new CompanionRequestError(status, 'Nope'));
    await poll(5000);
    expect(melodiqFetch).toHaveBeenCalledTimes(1);
  });

  it('keeps polling after another error', async () => {
    vi.mocked(melodiqFetch).mockRejectedValue(new CompanionRequestError(500));
    await poll(2500);
    expect(melodiqFetch).toHaveBeenCalledTimes(3);
  });
});
