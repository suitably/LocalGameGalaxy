import { describe, expect, it } from 'vitest';
import { processServerSongs } from './serverSongsProvider';

const HELPER = 'http://helper:3000';
const TOKEN = 'a&b#c+d %';
const tokenOf = (url: unknown) => new URL(String(url)).searchParams.get('token');

describe('processServerSongs media URLs', () => {
  it('carries a token with reserved characters unchanged to the server (#1509)', () => {
    const [song] = processServerSongs(
      [{ id: '1', audio: '/media?path=A/a.mp3', cover: `${HELPER}/media?path=A/a.jpg` }],
      `${HELPER}/`,
      TOKEN,
    );
    expect(tokenOf(song.audio)).toBe(TOKEN);
    expect(tokenOf(song.cover)).toBe(TOKEN);
  });

  it('adds no token to other servers or to links that have one', () => {
    const elsewhere = 'http://other/media?path=a.mp3';
    const [song] = processServerSongs(
      [{ id: '1', audio: elsewhere, vocalsAudio: '/media?path=a&token=x' }],
      HELPER,
      TOKEN,
    );
    expect(song.audio).toBe(elsewhere);
    expect(song.vocalsAudio).toBe(`${HELPER}/media?path=a&token=x`);
  });
});
