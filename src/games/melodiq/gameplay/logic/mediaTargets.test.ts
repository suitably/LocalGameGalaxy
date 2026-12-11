import { describe, expect, it } from 'vitest';
import {
  cleanMediaName,
  findFolderFile,
  folderTargetPath,
  isInstrumentalName,
} from './mediaTargets';

describe('isInstrumentalName', () => {
  it('ignores letter case', () => {
    expect(isInstrumentalName('Song [Instrumental].mp3')).toBe(true);
    expect(isInstrumentalName('song instrumental.mp3')).toBe(true);
    expect(isInstrumentalName('song.mp3')).toBe(false);
  });
});

describe('cleanMediaName', () => {
  it('trims and strips quotes', () => {
    expect(cleanMediaName('  "a b.mp3" ')).toBe('a b.mp3');
    expect(cleanMediaName("'x.mp4'")).toBe('x.mp4');
    expect(cleanMediaName('plain.mp3')).toBe('plain.mp3');
  });
});

describe('findFolderFile', () => {
  const f = (webkitRelativePath: string) => ({ webkitRelativePath });
  const files = [
    f('Songs/Artist - Title/a.mp3'),
    f('Songs/Artist - Title/v.mp4'),
    f('Songs/Other/a.mp3'),
  ];

  it('builds the target path without a leading ./', () => {
    expect(folderTargetPath('./Artist - Title', 'a.mp3')).toBe('Artist - Title/a.mp3');
  });

  it('finds the file inside the song folder', () => {
    expect(findFolderFile(files, 'Artist - Title', 'a.mp3')).toBe(files[0]);
    expect(findFolderFile(files, 'Other', 'a.mp3')).toBe(files[2]);
  });

  it('returns undefined when missing', () => {
    expect(findFolderFile(files, 'Artist - Title', 'x.mp3')).toBeUndefined();
  });
});
