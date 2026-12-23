// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { createFavoritesServer } from '../../../modules/song-library/testing/favoritesServer';
import { useNotesLibrary, type NotesLibrary } from './useNotesLibrary';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let library: NotesLibrary;
const Probe = ({ onLibrary }: { onLibrary: (value: NotesLibrary) => void }) => {
  const value = useNotesLibrary(true);
  useEffect(() => {
    onLibrary(value);
  });
  return null;
};

it('a tap adds one song when the favourites could not be loaded before (#1294)', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const server = createFavoritesServer(['a', 'b', 'c']);
  server.up = false;
  vi.stubGlobal('fetch', server.fetch);
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe onLibrary={(value) => (library = value)} />));
  server.up = true;
  await act(async () => void library.toggleFavorite('d'));
  await vi.waitFor(() => expect(server.writes.length).toBeGreaterThan(0));
  expect(server.favorites).toEqual(['d', 'a', 'b', 'c']);
  act(() => root.unmount());
});
