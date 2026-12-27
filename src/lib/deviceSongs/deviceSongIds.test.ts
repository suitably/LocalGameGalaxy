import { describe, expect, it } from 'vitest';
import { deviceSongFolder, songBaseName } from './deviceSongIds';

describe('names of device songs', () => {
  it('makes file names Android takes', () => {
    expect(songBaseName('AC/DC', ' T.N.T.  ')).toBe('ACDC - T.N.T');
    expect(songBaseName('..', '???')).toBe('');
    const long = songBaseName('ä'.repeat(200), 'x');
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(180);
  });

  it('knows the folder of a device song only', () => {
    expect(deviceSongFolder('device:ABBA - Waterloo/ABBA - Waterloo.txt')).toBe('ABBA - Waterloo');
    expect(deviceSongFolder('device:loose.txt')).toBeUndefined();
    expect(deviceSongFolder('local:a/b.txt')).toBeUndefined();
  });
});
