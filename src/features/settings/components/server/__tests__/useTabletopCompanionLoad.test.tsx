// @vitest-environment happy-dom
/** #1590: a failed load is reported instead of looking like an empty library. #2272: the rescan.
 *  #2300: the number of games follows a changed folder. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { companionRequest } from '../../../../../lib/companion/companionHttp';
import { CompanionRequestError } from '../../../../../lib/companion/companionRequest';
import { useTabletopCompanion, type TabletopCompanionState } from '../useTabletopCompanion';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../../../../lib/companion/companionSettings', () => ({ isHelperActive: () => true }));
vi.mock('../../../../../lib/companion/companionHttp', async (original) => ({
  ...(await original<object>()),
  companionRequest: vi.fn(),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const FAILED = 'settings.companion_tabletop_error_load';
const answers: Record<string, () => Promise<unknown>> = {};
let state: TabletopCompanionState;
let root: Root;
function Host() {
  const result = useTabletopCompanion();
  useEffect(() => {
    state = result;
  });
  return null;
}
const load = () => act(async () => root.render(<Host />));

beforeEach(() => {
  answers['/api/tabletop/status'] = async () => ({ gameCount: 3 });
  answers['/api/tabletop/config'] = async () => ({ directories: ['/games'] });
  answers['/api/tabletop/games/refresh'] = async () => ({});
  vi.mocked(companionRequest).mockImplementation((path) => answers[path]() as Promise<never>);
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

it('says that the server could not be loaded, until a load succeeds', async () => {
  const works = { ...answers };
  answers['/api/tabletop/status'] = () => Promise.reject(new Error('HTTP 404'));
  answers['/api/tabletop/config'] = () => Promise.reject(new Error('HTTP 404'));
  await load();
  expect(state).toMatchObject({ error: `${FAILED}: HTTP 404`, loading: false });

  Object.assign(answers, works);
  await act(() => state.refresh());
  expect(state).toMatchObject({ error: null, gamesCount: 3, directories: ['/games'] });
});

it('keeps what the other request answered', async () => {
  answers['/api/tabletop/config'] = () => Promise.reject(new Error('HTTP 403'));
  await load();
  expect(state).toMatchObject({ error: `${FAILED}: HTTP 403`, gamesCount: 3 });
});

it('reports a load that fails after a rescan', async () => {
  await load();
  expect(state.error).toBeNull();
  answers['/api/tabletop/config'] = () => Promise.reject(new Error('Failed to fetch'));
  await act(() => state.rescan());
  expect(state).toMatchObject({ error: `${FAILED}: server.error.offline`, actionLoading: false });
});

it('shows the number of games of the finished scan, also when one was running already', async () => {
  await load();
  vi.useFakeTimers();
  // a server from before #2272: it answers at once, and with 409 while it scans
  let scanEnds = Date.now() + 1_000;
  let scans = 0;
  const scanning = () => Date.now() < scanEnds;
  answers['/api/tabletop/status'] = async () => ({
    scanning: scanning(),
    gameCount: scans && !scanning() ? 4 : 3,
  });
  answers['/api/tabletop/games/refresh'] = async () => {
    if (scanning()) throw new CompanionRequestError(409, 'Scan already in progress');
    scans += 1;
    scanEnds = Date.now() + 1_000;
  };
  act(() => void state.rescan());
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(state).toMatchObject({ error: null, actionLoading: true });
  await act(() => vi.advanceTimersByTimeAsync(5_000));
  vi.useRealTimers();
  expect(state).toMatchObject({ error: null, actionLoading: false, gamesCount: 4 });
});

/** A server that scans for a second after every change of its folders, like `routes/config.ts`. */
function scanningServer(folders: Record<string, number>, configured: string[]) {
  let scanEnds = 0;
  const count = () => configured.reduce((sum, dir) => sum + (folders[dir] ?? 0), 0);
  let known = count();
  const scan = () => void (scanEnds = Date.now() + 1_000);
  vi.mocked(companionRequest).mockImplementation(async (path, init) => {
    init?.signal?.throwIfAborted();
    if (path === '/api/tabletop/config') return { directories: [...configured] } as never;
    if (path === '/api/tabletop/status') {
      const scanning = Date.now() < scanEnds;
      if (!scanning) known = count();
      return { scanning, gameCount: known } as never;
    }
    const { path: dir } = JSON.parse(String(init?.body)) as { path: string };
    if (init?.method === 'DELETE') configured.splice(configured.indexOf(dir), 1);
    else configured.push(dir);
    scan();
    return { success: true, directories: [...configured] } as never;
  });
  return { scan };
}
const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('the number of games follows the folders (#2300)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('after a folder was added and after one was removed', async () => {
    scanningServer({ '/games': 3, '/more': 2 }, ['/games']);
    await load();
    expect(state).toMatchObject({ gamesCount: 3, scanning: false });

    await act(() => state.addDirectory('/more'));
    // the folder is there at once and the next one can be entered during the scan
    expect(state).toMatchObject({
      directories: ['/games', '/more'],
      scanning: true,
      actionLoading: false,
    });
    await later(2_000);
    expect(state).toMatchObject({ gamesCount: 5, scanning: false, error: null });

    await act(() => state.removeDirectory('/games'));
    expect(state).toMatchObject({ directories: ['/more'], scanning: true, actionLoading: false });
    await later(2_000);
    expect(state).toMatchObject({ gamesCount: 2, scanning: false, error: null });
  });

  it('with a second folder added during the scan of the first', async () => {
    scanningServer({ '/games': 3, '/a': 2, '/b': 4 }, ['/games']);
    await load();
    await act(() => state.addDirectory('/a'));
    await later(700);
    await act(() => state.addDirectory('/b'));
    await later(700);
    expect(state).toMatchObject({ scanning: true });
    await later(1_000);
    expect(state).toMatchObject({ gamesCount: 9, scanning: false });
  });

  it('when the page is opened during a scan', async () => {
    const folders = { '/games': 3 };
    const server = scanningServer(folders, ['/games']);
    server.scan();
    folders['/games'] = 4;
    await load();
    expect(state).toMatchObject({ gamesCount: 3, scanning: true });
    await later(2_000);
    expect(state).toMatchObject({ gamesCount: 4, scanning: false });
  });

  it('or an error says that it is not known', async () => {
    scanningServer({ '/games': 3, '/more': 2 }, ['/games']);
    await load();
    await act(() => state.addDirectory('/more'));
    vi.mocked(companionRequest).mockRejectedValue(new Error('HTTP 500'));
    await later(2_000);
    expect(state).toMatchObject({ error: `${FAILED}: HTTP 500`, scanning: false });
  });

  it('asks no more once the page is closed', async () => {
    scanningServer({ '/games': 3, '/more': 2 }, ['/games']);
    await load();
    await act(() => state.addDirectory('/more'));
    act(() => root.render(null));
    vi.mocked(companionRequest).mockClear();
    await later(5_000);
    expect(companionRequest).not.toHaveBeenCalled();
  });
});
