import { describe, expect, it } from 'vitest';
import { scanLocalDirectory } from './localLibraryProvider';

const file = (name: string, content: BlobPart = 'media') => ({
  kind: 'file',
  name,
  getFile: async () => new File([content], name),
});

/** Scans one folder with these song texts and media files of these names. */
const scanSongs = (txts: BlobPart[], media: string[]) => {
  const children = [
    ...media.map((name) => file(name)),
    ...txts.map((txt, i) => file(`song${i}.txt`, txt)),
  ];
  const folder = {
    kind: 'directory',
    name: 'Songs',
    entries: async function* () {
      for (const child of children) yield [child.name, child];
    },
  } as unknown as FileSystemDirectoryHandle;
  return scanLocalDirectory(folder);
};

const scanSong = async (txt: BlobPart, media: string[]) => (await scanSongs([txt], media))[0];

const songTxt = (...headers: string[]) =>
  ['#TITLE:T', '#ARTIST:Die Ärzte', '#BPM:120', ...headers, ': 0 4 60 für', 'E', ''].join('\n');

/** Ä and ü have the same single byte in Windows-1252 as their code point. */
const windows1252 = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

describe('song texts that are not UTF-8 (#2605)', () => {
  it('reads Windows-1252 and plays the recording it names', async () => {
    const txt = windows1252(songTxt('#MP3:Die Ärzte.mp3'));
    const song = await scanSong(txt, ['ABBA - Waterloo.mp3', 'Die Ärzte.mp3']);
    expect(song.artist).toBe('Die Ärzte');
    expect(song.txtContent).toContain('für');
    expect(song.audioHandle?.name).toBe('Die Ärzte.mp3');
  });
});

describe('the recording a song names (#2605)', () => {
  const audioOf = async (headers: string[], media: string[]) =>
    (await scanSong(songTxt(...headers), media)).audioHandle?.name;

  it('is found when the file system writes the umlaut as two characters', async () => {
    const decomposed = 'Die Ärzte.mp3'.normalize('NFD');
    expect(await audioOf(['#MP3:Die Ärzte.mp3'], ['ABBA.mp3', decomposed])).toBe(decomposed);
  });

  it('is not replaced by another one when it is missing from a folder with several', async () => {
    const song = await scanSong(songTxt('#MP3:gone.mp3'), ['ABBA.mp3', 'Queen.mp3']);
    expect(song.audioHandle).toBeNull();
    expect(song.audio).toBeUndefined();
    expect(song.originalAudio).toBeUndefined();
  });

  it('is not the one another song of the folder names', async () => {
    const txts = [songTxt('#MP3:gone.mp3'), songTxt('#MP3:ABBA.mp3')];
    const recordings = async (media: string[]) =>
      (await scanSongs(txts, media)).map((song) => song.audioHandle?.name);
    expect(await recordings(['ABBA.mp3'])).toEqual([undefined, 'ABBA.mp3']);
    // nor the one left over: it may belong to a song without a text
    expect(await recordings(['ABBA.mp3', 'Queen.mp3'])).toEqual([undefined, 'ABBA.mp3']);
  });

  it('is the file in #AUDIO when the one in #MP3 is missing', async () => {
    const headers = ['#MP3:gone.mp3', '#AUDIO:song.m4a'];
    expect(await audioOf(headers, ['ABBA.mp3', 'song.m4a'])).toBe('song.m4a');
  });

  it('is the only audio file of the folder when that has another name', async () => {
    expect(await audioOf(['#MP3:gone.mp3'], ['song.m4a', 'cover.jpg'])).toBe('song.m4a');
  });

  it('is not one of the files the song names for something else', async () => {
    const headers = ['#MP3:gone.mp3', '#VIDEO:clip.webm', '#VOCALS:vocals.mp3'];
    expect(await audioOf(headers, ['clip.webm', 'vocals.mp3', 'song.m4a'])).toBe('song.m4a');
    expect(await audioOf(headers, ['vocals.mp3'])).toBeUndefined();
    expect(await audioOf(headers, ['clip.webm'])).toBe('clip.webm');
  });
});
