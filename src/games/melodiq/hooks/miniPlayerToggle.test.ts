import { describe, expect, it, vi } from 'vitest';
import type { Song, SongMeta } from '../db';
import type { MelodiqSessionHandle } from '../gameplay/types';
import { createMiniPlayerToggleHandler } from './miniPlayerToggle';
import type { PlaybackState } from './usePlaybackReporting';

const song = { id: 's1', title: 'Song', artist: 'Artist' } as Song;
const meta = song as SongMeta;

function setup(over: Partial<Parameters<typeof createMiniPlayerToggleHandler>[0]> = {}) {
  const togglePlay = vi.fn();
  const args = {
    sessionRef: { current: { togglePlay } as unknown as MelodiqSessionHandle },
    selectedSong: null,
    remoteSong: null,
    isTVConnected: false,
    isPlaying: false,
    sendRemoteCommand: vi.fn(),
    setPlaybackState: vi.fn(),
    onRestoreSession: vi.fn(),
    onNext: vi.fn(),
    ...over,
  };
  return { args, togglePlay, toggle: createMiniPlayerToggleHandler(args) };
}

describe('createMiniPlayerToggleHandler', () => {
  it('resumes a restored song before anything else', () => {
    const onResumeRestored = vi.fn();
    const clientTogglePlay = vi.fn();
    const { toggle } = setup({ onResumeRestored, clientTogglePlay, selectedSong: song });
    toggle();
    expect(onResumeRestored).toHaveBeenCalledTimes(1);
    expect(clientTogglePlay).not.toHaveBeenCalled();
  });

  it('a phone sends its command to the host', () => {
    const clientTogglePlay = vi.fn();
    const { toggle, togglePlay } = setup({ clientTogglePlay, selectedSong: song });
    toggle();
    expect(clientTogglePlay).toHaveBeenCalledTimes(1);
    expect(togglePlay).not.toHaveBeenCalled();
  });

  it('pauses the local session without opening it', () => {
    const { toggle, togglePlay, args } = setup({ selectedSong: song, isPlaying: true });
    toggle();
    expect(togglePlay).toHaveBeenCalledTimes(1);
    expect(args.onRestoreSession).not.toHaveBeenCalled();
  });

  it('resumes the local session and opens it, unless a TV shows it', () => {
    const local = setup({ selectedSong: song });
    local.toggle();
    expect(local.togglePlay).toHaveBeenCalledTimes(1);
    expect(local.args.onRestoreSession).toHaveBeenCalledTimes(1);

    const tv = setup({ selectedSong: song, isTVConnected: true });
    tv.toggle();
    expect(tv.togglePlay).toHaveBeenCalledTimes(1);
    expect(tv.args.onRestoreSession).not.toHaveBeenCalled();
  });

  it('pauses and resumes a song that plays on the TV', () => {
    const playing = setup({ remoteSong: meta, isTVConnected: true, isPlaying: true });
    playing.toggle();
    expect(playing.args.sendRemoteCommand).toHaveBeenCalledWith({ command: 'PAUSE' });
    const update = vi.mocked(playing.args.setPlaybackState).mock.calls[0][0] as (
      prev: PlaybackState,
    ) => PlaybackState;
    expect(update({ isPlaying: true, currentTime: 3, duration: 9, progress: 33 }).isPlaying).toBe(
      false,
    );

    const paused = setup({ remoteSong: meta, isTVConnected: true });
    paused.toggle();
    expect(paused.args.sendRemoteCommand).toHaveBeenCalledWith({ command: 'RESUME' });
  });

  it('starts the queue when nothing is selected', () => {
    const { toggle, args } = setup();
    toggle();
    expect(args.onNext).toHaveBeenCalledTimes(1);
  });
});
