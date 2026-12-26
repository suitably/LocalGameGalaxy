import { describe, expect, it, vi } from 'vitest';
import type { Song } from '../db';
import { hasCompanionMedia, mediaFileName, songForScreen, songWithFiles } from './tvSongData';

const HELPER = 'https://home.example/server';
const base: Song = { id: 's', title: 'T', artist: 'A' };

describe('songForScreen (#2159)', () => {
  it('puts the media key in the place of the host key, in both forms of a URL', () => {
    const song = {
      ...base,
      audio: '/media?path=a%20b.mp3&token=host&v=2',
      video: `${HELPER}/media?token=host&path=v.mp4`,
      cover: '/media?path=c.jpg',
    };
    expect(songForScreen(song, HELPER, 'm k')).toEqual({
      ...base,
      audio: `${HELPER}/media?path=a%20b.mp3&v=2&token=m%20k`,
      video: `${HELPER}/media?path=v.mp4&token=m%20k`,
      cover: `${HELPER}/media?path=c.jpg&token=m%20k`,
    });
  });

  it.each(['key', null])('drops a URL with a key of another server (media key: %s)', (mediaKey) => {
    const song = { ...base, audio: 'http://old.example/media?path=a.mp3&token=host' };
    expect(songForScreen(song, HELPER, mediaKey)).toEqual(base);
  });

  it.each(['key', null])(
    'keeps public URLs, names, paths and files (media key: %s)',
    (mediaKey) => {
      const audio = new Blob(['x']);
      const song = {
        ...base,
        audio,
        video: 'https://www.youtube.com/watch?v=abc',
        cover: 'cover.jpg',
        dirPath: '/media/usb/songs',
      };
      const forScreen = songForScreen(song, HELPER, mediaKey);
      expect(forScreen).toEqual(song);
      expect(forScreen.audio).toBe(audio);
    },
  );

  it('leaves out scores without a media key: they are only URLs', () => {
    const scores = [{ file: 'a.mxl', url: '/media?path=a.mxl&token=host', hasMarks: false }];
    expect(songForScreen({ ...base, scores }, HELPER, null)).toEqual(base);
  });
});

describe('hasCompanionMedia', () => {
  it.each<[string, Partial<Song>, boolean]>([
    ['a server song', { audio: '/media?path=a.mp3&token=t' }, true],
    ['a song with only a cover there', { cover: `${HELPER}/media?path=c.jpg` }, true],
    ['a local song', { audio: new Blob(['x']), dirPath: '/media/usb' }, false],
    ['a YouTube song', { video: 'https://youtu.be/abc' }, false],
  ])('%s', (_name, song, expected) => {
    expect(hasCompanionMedia({ ...base, ...song }, HELPER)).toBe(expected);
  });
});

describe('songWithFiles', () => {
  it('loads each file once, with the host key, and knows which is only the video', async () => {
    const load = vi.fn(async () => null);
    const mix = '/media?path=mix.mp3&token=host';
    const song = { ...base, audio: mix, originalAudio: mix, video: '/media?path=v.mp4' };
    const files = songWithFiles(song, HELPER, 'host', load) as unknown as Record<
      string,
      { getFile: () => Promise<File | null> }
    >;
    expect(files.audio).toBe(files.originalAudio);
    expect(load).not.toHaveBeenCalled();
    await files.audio.getFile();
    await files.video.getFile();
    expect(load.mock.calls).toEqual([
      [`${HELPER}${mix}`, false],
      [`${HELPER}/media?path=v.mp4&token=host`, true],
    ]);
  });

  it('leaves local files and public URLs', () => {
    const song = { ...base, audio: new Blob(['x']), video: 'https://youtu.be/abc' };
    expect(songWithFiles(song, HELPER, 'host', async () => null)).toEqual(song);
  });
});

it.each([
  ['/media?path=%2Fsongs%2FA%20B%2Fclip.avi&token=t', 'clip.avi'],
  ['/media?token=t&path=C%3A%5Csongs%5Cmix.mp3', 'mix.mp3'],
  ['/media', 'media'],
])('names the file of %s', (url, name) => expect(mediaFileName(url)).toBe(name));
