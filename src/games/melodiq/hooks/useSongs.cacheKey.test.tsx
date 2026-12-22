// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { fetchServerSongs } from '../logic/serverSongsProvider';
import { SongsProvider } from './useSongs';

vi.mock('../logic/serverSongsProvider', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchServerSongs: vi.fn(),
}));
vi.mock('./SongLibraryProvider', () => ({
  SongLibraryProvider: ({ children }: { children: React.ReactNode }) => children,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => window.history.replaceState({}, '', '/'));

describe('song list cache of a phone (#1241)', () => {
  it('keeps the host list under the phone key, also when the page changed before the answer', async () => {
    let answer: (songs: Record<string, unknown>[]) => void = () => {};
    vi.mocked(fetchServerSongs).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    storage.setJson(STORAGE_KEYS.MELODIQ_META_CACHE_LEGACY, [{ id: 'old' }]);
    window.history.replaceState({}, '', '/games/melodiq?role=client&party=ABCD');
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<SongsProvider>x</SongsProvider>));
    await vi.waitFor(() => expect(fetchServerSongs).toHaveBeenCalled());

    window.history.replaceState({}, '', '/games/melodiq?room=ABCD');
    await act(async () => answer([{ id: 'h1', title: 'Host song', artist: 'A' }]));

    await vi.waitFor(() =>
      expect(storage.get(STORAGE_KEYS.MELODIQ_PHONE_META_CACHE)).toContain('Host song'),
    );
    expect(storage.get(STORAGE_KEYS.MELODIQ_META_CACHE)).toBeFalsy();
    expect(storage.get(STORAGE_KEYS.MELODIQ_META_CACHE_LEGACY)).toBeFalsy();
    act(() => root.unmount());
  });
});
