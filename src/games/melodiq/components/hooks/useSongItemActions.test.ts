import { describe, expect, it, vi } from 'vitest';
import { getSongItemActions } from './useSongItemActions';

describe('getSongItemActions for guests', () => {
  it('hands the tap to the selection handler, which explains the refusal', () => {
    const handleSelectSong = vi.fn();
    const handleDownloadAndQueue = vi.fn();
    const { onClick } = getSongItemActions({
      song: { usdbId: '7', title: 'Title', artist: 'Band' } as never,
      songs: [],
      jobs: [],
      isGuest: true,
      handleSelectSong,
      handleDownloadAndQueue,
      handleDownloadOnly: vi.fn(),
    });
    onClick();
    expect(handleSelectSong).toHaveBeenCalledWith({ id: '7', title: 'Title', artist: 'Band' });
    expect(handleDownloadAndQueue).not.toHaveBeenCalled();
  });
});
