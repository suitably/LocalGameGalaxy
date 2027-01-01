// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import {
  notifyCompanionSettingsChanged,
  notifyServerConnectionChanged,
} from '../../../lib/companion/companionSettingsEvents';
import { setHelperActive, setHelperServer } from '../../../lib/companion/companionSettings';
import { melodiqFetch } from '../api/melodiqFetch';
import { useDownloads } from './useDownloads';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const JOB = { jobId: 'job-1', status: 'running', progress: 40, error: null, log: [] };

function Host({ interval = 1000 }: { interval?: number }) {
  const { jobs } = useDownloads(interval);
  return <>{jobs.map((job) => job.jobId).join()}</>;
}

describe('useDownloads polling', () => {
  let root: Root;
  let container: HTMLElement;
  const poll = async (ms: number, interval?: number) => {
    await act(async () => root.render(<Host interval={interval} />));
    await act(() => vi.advanceTimersByTimeAsync(ms));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    setHelperServer('http://server:3000', 'token');
    container = document.createElement('div');
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.mocked(melodiqFetch).mockReset();
    localStorage.clear();
  });

  it.each([
    ['was never set up', () => localStorage.clear()],
    ['is switched off', () => setHelperActive(false)],
  ])('asks nothing of a server that %s (#2598)', async (_, without) => {
    without();
    await poll(5000);
    expect(melodiqFetch).not.toHaveBeenCalled();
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

  describe('when the server connection changes', () => {
    /** Answers the USDB list with `JOB`, the separator list with nothing. */
    const answerJobs = () =>
      vi
        .mocked(melodiqFetch)
        .mockImplementation(async (path) => (path === '/api/usdb/jobs' ? [JOB] : []));
    const refuse = () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(melodiqFetch).mockRejectedValue(new CompanionRequestError(401, 'Nope'));
    };
    const change = async (notify: () => void, ms = 0) => {
      await act(async () => notify());
      await act(() => vi.advanceTimersByTimeAsync(ms));
    };

    it('polls again after a refusal and shows the jobs (#2266)', async () => {
      refuse();
      await poll(5000);
      answerJobs();
      await change(notifyServerConnectionChanged);
      expect(container.textContent).toBe('job-1');

      vi.mocked(melodiqFetch).mockClear();
      await change(() => {}, 3000);
      expect(melodiqFetch).toHaveBeenCalledTimes(6);
    });

    it('polls again when a setting change names the key', async () => {
      refuse();
      await poll(5000);
      answerJobs();
      await change(() => notifyCompanionSettingsChanged({ helperToken: 'new' }));
      expect(container.textContent).toBe('job-1');
    });

    it('stays stopped when another setting changes', async () => {
      refuse();
      await poll(5000);
      await change(() => notifyCompanionSettingsChanged({ signalingUrl: 'wss://x' }), 5000);
      expect(melodiqFetch).toHaveBeenCalledTimes(1);
    });

    it('is not stopped by a late refusal of the old key', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      let refuseOld = (_: unknown) => {};
      vi.mocked(melodiqFetch).mockReturnValueOnce(new Promise((_, no) => (refuseOld = no)));
      await poll(0);
      answerJobs();
      await change(notifyServerConnectionChanged);
      vi.mocked(melodiqFetch).mockClear();
      await change(() => refuseOld(new CompanionRequestError(401, 'Nope')), 2000);
      expect(melodiqFetch).toHaveBeenCalledTimes(4);
    });

    it('keeps one polling loop when it was running', async () => {
      answerJobs();
      await poll(500);
      await change(notifyServerConnectionChanged);
      vi.mocked(melodiqFetch).mockClear();
      await change(() => {}, 3000);
      expect(melodiqFetch).toHaveBeenCalledTimes(6);
    });

    it('stays off where polling is disabled', async () => {
      await poll(0, 0);
      await change(notifyServerConnectionChanged, 5000);
      expect(melodiqFetch).not.toHaveBeenCalled();
    });
  });
});
