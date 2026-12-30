// @vitest-environment happy-dom
import React, { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseSongsResult } from './useSongsCore';

const PATH = 'ABBA - Waterloo/ABBA - Waterloo.txt';
const TXT = '#TITLE:Waterloo\n#ARTIST:ABBA\n#MP3:x.m4a\n#BPM:300\n: 0 4 10 My\nE';
const plugin = vi.hoisted(() => ({
  list: vi.fn(),
  removeFolder: vi.fn(),
  usdbAccount: vi.fn(),
  usdbLogin: vi.fn(),
  usdbLogout: vi.fn(),
  usdbRequest: vi.fn(),
}));
vi.mock('@capacitor/core', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Capacitor: {
    isNativePlatform: () => true,
    isPluginAvailable: (name: string) => name === 'SongStore',
    convertFileSrc: (path: string) => `https://localhost/_capacitor_file_${path}`,
    getPlatform: () => 'android',
  },
  registerPlugin: () => plugin,
}));
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./SongLibraryProvider', () => ({
  SongLibraryProvider: ({ children }: { children: React.ReactNode }) => children,
}));

import { melodiqFetch } from '../api/melodiqFetch';
import { DeviceUsdbDialog } from '../components/DeviceUsdbDialog';
import { SongsProvider } from './useSongs';
import { useSongs } from './useSongsCore';
import { useSearchFilters } from './useSearchFilters';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let container: HTMLElement;
/** What the pages below the provider see. */
const seen = {} as { songs: UseSongsResult; search: ReturnType<typeof useSearchFilters> };
const requested: string[] = [];

const Probe: React.FC = () => {
  const songs = useSongs();
  const search = useSearchFilters(songs.songs);
  useEffect(() => {
    Object.assign(seen, { songs, search });
  });
  return null;
};
const show = (children: React.ReactNode) =>
  act(async () => root.render(<MemoryRouter>{children}</MemoryRouter>));
const type = (input: Element | null, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  requested.length = 0;
  plugin.list.mockResolvedValue({
    root: '/songs',
    files: [
      { path: PATH, size: 1, modified: 1 },
      { path: 'ABBA - Waterloo/x.m4a', size: 1, modified: 1 },
    ],
  });
  plugin.removeFolder.mockResolvedValue(undefined);
  plugin.usdbAccount.mockResolvedValue({ username: null });
  plugin.usdbLogin.mockResolvedValue(undefined);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    requested.push(String(url));
    return new Response(String(url).endsWith('.txt') ? TXT : 'audio');
  });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('the Android app as song host', () => {
  it('lists and opens its own songs without asking a server', async () => {
    await show(
      <SongsProvider>
        <Probe />
      </SongsProvider>,
    );
    await vi.waitFor(() => expect(seen.songs.songs).toHaveLength(1));
    expect(seen.songs).toMatchObject({ isLoading: false, hasConnectionError: false });
    expect(seen.songs.songs[0]).toMatchObject({ id: `device:${PATH}`, source: 'device' });

    const song = await seen.songs.getSongById(`device:${PATH}`);
    expect(song?.txtContent).toBe(TXT);
    const audio = await (song?.audio as FileSystemFileHandle).getFile();
    expect(audio).toMatchObject({ name: 'x.m4a', type: 'audio/mp4' });
    expect(requested.every((url) => url.startsWith('https://localhost/_capacitor_file_'))).toBe(
      true,
    );
  });

  it('drops a deleted song from the library', async () => {
    await show(
      <SongsProvider>
        <Probe />
      </SongsProvider>,
    );
    await vi.waitFor(() => expect(seen.songs.songs).toHaveLength(1));
    plugin.list.mockResolvedValue({ root: '/songs', files: [] });
    await act(async () => {
      await melodiqFetch(`/api/songs/${seen.songs.songs[0].id}`, { method: 'DELETE' });
    });
    expect(plugin.removeFolder).toHaveBeenCalledWith({ folder: 'ABBA - Waterloo' });
    await vi.waitFor(() => expect(seen.songs.songs).toEqual([]));
  });

  it('asks for the USDB login in place and searches again after it', async () => {
    plugin.usdbRequest.mockRejectedValue(
      Object.assign(new Error('no login'), { code: 'LOGIN_REQUIRED' }),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await show(
      <SongsProvider>
        <Probe />
      </SongsProvider>,
    );
    await act(async () => {
      seen.search.setIsOnlineSearch(true);
      seen.search.setSearchQuery('abba - waterloo');
    });
    await vi.waitFor(() => expect(seen.search.needsUsdbSignIn).toBe(true), { timeout: 3000 });
    const before = plugin.usdbRequest.mock.calls.length;
    await act(async () => seen.search.closeUsdbSignIn(true));
    expect(seen.search.needsUsdbSignIn).toBe(false);
    await vi.waitFor(() => expect(plugin.usdbRequest.mock.calls.length).toBeGreaterThan(before), {
      timeout: 3000,
    });
  });
});

describe('DeviceUsdbDialog', () => {
  const field = (kind: string) => document.querySelector(`input[autocomplete="${kind}"]`);
  const submit = () =>
    act(async () => document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());

  it('signs in, and says when USDB refuses the login', async () => {
    const onClose = vi.fn();
    plugin.usdbLogin.mockRejectedValueOnce(
      Object.assign(new Error('refused'), { code: 'LOGIN_REQUIRED' }),
    );
    await show(<DeviceUsdbDialog open onClose={onClose} />);
    await type(field('username'), ' singer ');
    await type(field('current-password'), 'secret');
    await submit();
    expect(document.body.textContent).toContain('melodiq.device_songs.login_refused');
    expect(onClose).not.toHaveBeenCalled();
    await submit();
    expect(plugin.usdbLogin).toHaveBeenLastCalledWith({ username: 'singer', password: 'secret' });
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it('shows the account and signs out', async () => {
    plugin.usdbAccount.mockResolvedValue({ username: 'singer' });
    plugin.usdbLogout.mockResolvedValue(undefined);
    const onClose = vi.fn();
    await show(<DeviceUsdbDialog open onClose={onClose} />);
    const signOut = [...document.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('sign_out'),
    );
    await act(async () => signOut?.click());
    expect(plugin.usdbLogout).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledWith(false);
  });
});
