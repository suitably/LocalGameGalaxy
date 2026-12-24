// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notifyCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';
import { createFavoritesServer } from '../../../modules/song-library/testing/favoritesServer';
import { openSongLibrary, settle } from './testing/openSongLibrary';
import type { SongLibraryState } from './useSongLibrary';

const companion = vi.hoisted(() => ({ url: 'http://server' }));
vi.mock('../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isHelperActive: () => true,
  getHelperUrl: () => companion.url,
  getHelperToken: () => 'token',
}));

let close = () => {};
let library: SongLibraryState;
const open = async (server: ReturnType<typeof createFavoritesServer>) => {
  close = await openSongLibrary(server, (value) => (library = value));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  close();
  companion.url = 'http://server';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('playlists while the lists are loading (#1317)', () => {
  const stored = (name: string) => ({
    id: name,
    name,
    songs: ['a'],
    shared: false,
    mine: true,
    updatedAt: 1,
  });
  const names = () => library.playlists.map((p) => p.name);
  const hold = () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    return { held, release };
  };
  const run = async (action: () => unknown) => {
    await act(async () => void action());
    await settle();
  };

  it('keeps a playlist created during the first load, and the songs added to it', async () => {
    const server = createFavoritesServer(['f']);
    const read = hold();
    server.slowRead = read.held;
    await open(server);
    server.playlists = [stored('Elsewhere')];
    await run(() => library.createPlaylist('Party'));
    expect(names()).toEqual(['Party']);
    await run(read.release);
    expect(names()).toEqual(['Elsewhere', 'Party']);
    expect(library.favorites).toEqual(['f']);
    await run(() => library.addSongsToPlaylist('new-Party', ['s']));
    expect(server.playlists.find((p) => p.name === 'Party')?.songs).toEqual(['s']);
  });

  it('waits for a change the server has not answered yet', async () => {
    const server = createFavoritesServer([]);
    server.playlists = [stored('Old'), stored('Other')];
    await open(server);
    const [read, write] = [hold(), hold()];
    server.slowRead = read.held;
    await run(() => library.refresh());
    server.slowPlaylistWrite = write.held;
    await run(() => library.deletePlaylist('Old'));
    await run(read.release);
    expect(names()).toEqual(['Other']);
    server.playlists = [...server.playlists, stored('Third')];
    await run(write.release);
    expect(names()).toEqual(['Other', 'Third']);
  });

  it('shows a playlist once when a load finds it before its creation is answered', async () => {
    const server = createFavoritesServer([]);
    await open(server);
    const write = hold();
    server.slowPlaylistWrite = write.held;
    await run(() => library.createPlaylist('Party'));
    await run(() => library.refresh());
    await run(write.release);
    expect(names()).toEqual(['Party']);
  });

  it('shows no playlist of the previous server after a change of the address', async () => {
    const server = createFavoritesServer([]);
    server.playlists = [stored('Old server')];
    await open(server);
    const write = hold();
    server.slowPlaylistWrite = write.held;
    await run(() => library.createPlaylist('Late'));
    server.up = false;
    companion.url = 'http://other';
    await run(() => notifyCompanionSettingsChanged());
    expect(names()).toEqual([]);
    await run(write.release);
    expect(names()).toEqual([]);
  });
});
