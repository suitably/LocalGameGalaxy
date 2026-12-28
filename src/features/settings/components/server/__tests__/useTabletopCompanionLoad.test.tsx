// @vitest-environment happy-dom
/** #1590: a failed load is reported instead of looking like an empty library. #2272: the rescan. */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
