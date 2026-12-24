import { act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';
import { NotifyContext } from '../../../../hooks/notifyContextCore';
import { SongLibraryProvider } from '../SongLibraryProvider';
import { useSongLibrary, type SongLibraryState } from '../useSongLibrary';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const Probe = ({ onLibrary }: { onLibrary: (value: SongLibraryState) => void }) => {
  const value = useSongLibrary();
  useEffect(() => {
    onLibrary(value);
  });
  return null;
};

/**
 * Mounts the real provider on a test server and passes on every state of the library; needs fake
 * timers and a mocked `companionSettings` with an active companion. Returns the unmount.
 */
export async function openSongLibrary(
  server: { fetch: (url: string, init?: RequestInit) => Promise<Response> },
  onLibrary: (value: SongLibraryState) => void,
  notify: () => void = () => {},
): Promise<() => void> {
  vi.stubGlobal('fetch', server.fetch);
  const root = createRoot(document.createElement('div'));
  const probe = createElement(Probe, { onLibrary });
  const provider = createElement(SongLibraryProvider, { hasLocalFolder: false, children: probe });
  await act(async () =>
    root.render(createElement(NotifyContext.Provider, { value: notify }, provider)),
  );
  return () => act(() => root.unmount());
}

/** Lets every answer that is ready arrive. */
export const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
