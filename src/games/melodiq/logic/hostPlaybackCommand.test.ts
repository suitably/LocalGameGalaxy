import { describe, expect, it } from 'vitest';
import { hostPlaybackActionFor, type HostPlaybackSnapshot } from './hostPlaybackCommand';

const playing: HostPlaybackSnapshot = { hasSelectedSong: true, isPlaying: true, queueLength: 0 };
const paused: HostPlaybackSnapshot = { hasSelectedSong: true, isPlaying: false, queueLength: 0 };
const idle: HostPlaybackSnapshot = { hasSelectedSong: false, isPlaying: false, queueLength: 2 };

describe('hostPlaybackActionFor (#1025)', () => {
  it('keeps a playing song running on play (stale phone state)', () => {
    expect(hostPlaybackActionFor('play', playing)).toBe('none');
  });

  it('starts a paused song on play', () => {
    expect(hostPlaybackActionFor('play', paused)).toBe('toggle');
  });

  it('pauses only a playing song', () => {
    expect(hostPlaybackActionFor('pause', playing)).toBe('toggle');
    expect(hostPlaybackActionFor('pause', paused)).toBe('none');
  });

  it('flips the state on toggle', () => {
    expect(hostPlaybackActionFor('toggle', playing)).toBe('toggle');
    expect(hostPlaybackActionFor('toggle', paused)).toBe('toggle');
  });

  it('starts the queue on play or toggle without a song, never on pause', () => {
    expect(hostPlaybackActionFor('play', idle)).toBe('play_next');
    expect(hostPlaybackActionFor('toggle', idle)).toBe('play_next');
    expect(hostPlaybackActionFor('pause', idle)).toBe('none');
    expect(hostPlaybackActionFor('play', { ...idle, queueLength: 0 })).toBe('none');
  });

  it('accepts upper case names and plays the next song on next', () => {
    expect(hostPlaybackActionFor('PLAY', playing)).toBe('none');
    expect(hostPlaybackActionFor('next', playing)).toBe('play_next');
    expect(hostPlaybackActionFor('restart', playing)).toBe('none');
  });
});
