// @vitest-environment happy-dom
/** #2267: a server that takes the connection and never answers must not hold the lists for ever. */
import { act, useEffect } from 'react';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { setHelperActive, setHelperUrl } from '../../../lib/companion/companionSettings';
import { silentServer } from '../../../lib/companion/testing/silentServer';
import { useDownloads, type DownloadJob } from './useDownloads';
import { SongsProvider } from './useSongs';
import { useSongs, type UseSongsResult } from './useSongsCore';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('./SongLibraryProvider', () => ({
  SongLibraryProvider: ({ children }: { children: ReactNode }) => children,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  setHelperUrl('http://server:3000');
  setHelperActive(true);
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('ends "Loading songs…" with the server that cannot be reached', async () => {
  vi.stubGlobal('fetch', silentServer());
  let songs: UseSongsResult | undefined;
  function Songs() {
    const current = useSongs();
    useEffect(() => {
      songs = current;
    });
    return null;
  }
  await act(async () =>
    root.render(
      <SongsProvider>
        <Songs />
      </SongsProvider>,
    ),
  );
  expect(songs).toMatchObject({ isLoading: true, hasConnectionError: false });
  await act(() => vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS));
  expect(songs).toMatchObject({ isLoading: false, hasConnectionError: true });
});

it('asks for the jobs again after a request without an answer', async () => {
  const server = silentServer();
  vi.stubGlobal('fetch', server);
  let jobs: DownloadJob[] = [];
  function Jobs() {
    const current = useDownloads(1000).jobs;
    useEffect(() => {
      jobs = current;
    });
    return null;
  }
  await act(async () => root.render(<Jobs />));
  server.mockImplementation(async (url) =>
    Response.json(String(url).endsWith('/api/usdb/jobs') ? [{ jobId: 'j1' }] : []),
  );
  await act(() => vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS + 1000));
  expect(jobs).toEqual([{ jobId: 'j1' }]);
});
