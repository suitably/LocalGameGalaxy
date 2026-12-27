import { describe, expect, it } from 'vitest';
import { isOnThisDevice, mergeLibraries, toLocalSongMeta } from './localSongMeta';
import { type LocalSong } from './localLibraryProvider';

describe('localSongMeta', () => {
  it.each([
    ['local', true],
    ['device', true],
    ['server', false],
    [undefined, false],
  ])('a song with source %s is on this device: %s', (source, expected) => {
    expect(isOnThisDevice({ source })).toBe(expected);
  });

  it.each(['local', 'device'] as const)('keeps the album and source of a %s song', (source) => {
    const meta = toLocalSongMeta({
      id: 'l1',
      source,
      title: 'T',
      artist: 'A',
      album: 'Best Of',
    } as LocalSong);
    expect(meta).toMatchObject({ id: 'l1', source, album: 'Best Of' });
  });

  it.each([
    ['local', true],
    ['device', true],
    ['server', false],
    [undefined, false],
  ])('knows whether a song with the source %s is on this device', (source, expected) => {
    expect(isOnThisDevice({ source })).toBe(expected);
  });

  it('prefers local songs over server songs with the same id', () => {
    const local = [{ id: 'a', title: 'local', artist: '' }];
    const server = [
      { id: 'a', title: 'server', artist: '' },
      { id: 'b', title: 'b', artist: '' },
    ];
    expect(mergeLibraries(local, server).map((s) => s.title)).toEqual(['local', 'b']);
    expect(mergeLibraries([], server)).toBe(server);
    expect(mergeLibraries(local, [])).toBe(local);
  });
});
