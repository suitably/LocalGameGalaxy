// @vitest-environment happy-dom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setHelperServer } from '../../../lib/companion/companionSettings';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { hasStorageWriteFailed } from '../../../lib/storageWriteFailure';
import { fakeCaches } from './testing/fakeCaches';
import { SongsProvider } from './useSongs';
import { useSongs, type UseSongsResult } from './useSongsCore';

vi.mock('./SongLibraryProvider', () => ({
  SongLibraryProvider: ({ children }: { children: React.ReactNode }) => children,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** What a browser gives one origin, in characters. */
const QUOTA = 5_200_000;
const media = (i: number, file: string) =>
  `/media?path=${encodeURIComponent(`/home/family/Music/UltraStar/Artist ${i} - Title ${i}/${file}`)}&token=${'t'.repeat(48)}&v=1767225600000`;
const library = Array.from({ length: 6000 }, (_, i) => ({
  id: `s${i}`,
  title: `Title ${i}`,
  artist: `Artist ${i}`,
  audio: media(i, 'song.mp3'),
  originalAudio: media(i, 'song.mp3'),
  cover: media(i, 'cover.jpg'),
  video: media(i, 'video.mp4'),
  hasNotes: true,
}));

let seen: UseSongsResult;
const Probe: React.FC = () => {
  const songs = useSongs();
  useEffect(() => {
    seen = songs;
  });
  return null;
};
let unmount = () => {};
async function open() {
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <SongsProvider>
        <Probe />
      </SongsProvider>,
    ),
  );
  unmount = () => act(() => root.unmount());
}
const settled = (songs: number) =>
  act(() => vi.waitFor(() => expect(seen.songs).toHaveLength(songs)));

beforeEach(() => {
  storage.clear();
  setHelperServer('http://localhost:3000', 'token');
  vi.stubGlobal('caches', fakeCaches());
  const write = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (value.length > QUOTA) throw new DOMException('full', 'QuotaExceededError');
    write.call(this, key, value);
  });
});
afterEach(() => {
  unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a library of 6,000 songs (#2591)', () => {
  it('raises no storage warning and is there after a reload, before the server answers', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(library));
    await open();
    await settled(6000);
    expect(hasStorageWriteFailed()).toBe(false);
    unmount();

    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    await open();
    await settled(6000);
    expect(seen.isLoading).toBe(false);
  });

  it('is listed when the browser refuses to keep it, without a storage warning', async () => {
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('blocked')) });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(library));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await open();
    await settled(6000);
    expect(hasStorageWriteFailed()).toBe(false);
  });

  it('frees the room of the lists earlier versions stored', async () => {
    const old = [
      STORAGE_KEYS.MELODIQ_META_CACHE,
      STORAGE_KEYS.MELODIQ_PHONE_META_CACHE,
      STORAGE_KEYS.MELODIQ_META_CACHE_LEGACY,
    ];
    old.forEach((key) => storage.setJson(key, [{ id: 'old' }]));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(library));
    await open();
    await settled(6000);
    expect(old.filter((key) => storage.get(key))).toEqual([]);
  });
});
