// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchServerSongs, getHelperConfig } from '../logic/serverSongsProvider';
import { PHONE_LIST_KEY, readStoredSongs, serverListKey } from '../logic/storedServerSongs';
import { fakeCaches } from './testing/fakeCaches';
import { SongsProvider } from './useSongs';

vi.mock('../logic/serverSongsProvider', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchServerSongs: vi.fn(),
}));
vi.mock('./SongLibraryProvider', () => ({
  SongLibraryProvider: ({ children }: { children: React.ReactNode }) => children,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('song list cache of a phone (#1241)', () => {
  it('keeps the host list under the phone key, also when the page changed before the answer', async () => {
    let answer: (songs: Record<string, unknown>[]) => void = () => {};
    vi.mocked(fetchServerSongs).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    vi.stubGlobal('caches', fakeCaches());
    window.history.replaceState({}, '', '/games/melodiq?role=client&party=ABCD');
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<SongsProvider>x</SongsProvider>));
    await vi.waitFor(() => expect(fetchServerSongs).toHaveBeenCalled());

    window.history.replaceState({}, '', '/games/melodiq?room=ABCD');
    await act(async () => answer([{ id: 'h1', title: 'Host song', artist: 'A' }]));

    await vi.waitFor(async () =>
      expect(await readStoredSongs(PHONE_LIST_KEY)).toMatchObject([{ title: 'Host song' }]),
    );
    expect(await readStoredSongs(serverListKey(getHelperConfig().url))).toBeNull();
    act(() => root.unmount());
  });
});
