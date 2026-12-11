import { describe, expect, it } from 'vitest';
import { decideTvSongEnd, type TvSongEndInput } from './tvSongEnd';

const base: TvSongEndInput = {
  isTVConnected: true,
  hasHostSession: false,
  hasSingers: true,
  noPlayersDelay: 10,
  withPlayersDelay: 0,
};

describe('decideTvSongEnd', () => {
  it('ignores the TV event when the host has its own session, with or without singers', () => {
    expect(decideTvSongEnd({ ...base, hasHostSession: true })).toEqual({ kind: 'ignore' });
    expect(decideTvSongEnd({ ...base, hasHostSession: true, hasSingers: false })).toEqual({
      kind: 'ignore',
    });
    expect(decideTvSongEnd({ ...base, hasHostSession: true, withPlayersDelay: 5 })).toEqual({
      kind: 'ignore',
    });
  });

  it('ignores it without a TV', () => {
    expect(decideTvSongEnd({ ...base, isTVConnected: false })).toEqual({ kind: 'ignore' });
  });

  it('remote-only with singers and manual autoplay waits for the host', () => {
    expect(decideTvSongEnd(base)).toEqual({ kind: 'wait' });
  });

  it('remote-only with singers and a delay advances after that delay', () => {
    expect(decideTvSongEnd({ ...base, withPlayersDelay: 7 })).toEqual({
      kind: 'advance',
      delaySeconds: 7,
    });
  });

  it('remote-only without singers uses the no-players delay', () => {
    expect(decideTvSongEnd({ ...base, hasSingers: false })).toEqual({
      kind: 'advance',
      delaySeconds: 10,
    });
    expect(decideTvSongEnd({ ...base, hasSingers: false, noPlayersDelay: 0 })).toEqual({
      kind: 'wait',
    });
  });
});
