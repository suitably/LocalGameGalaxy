import { useCallback, useEffect } from 'react';
import type { Song, SongMeta } from '../db';
import type { MelodiqView } from './useMelodiqNavigation';
import { createLogger } from '../../../lib/logger';

const log = createLogger('MelodiqTvHandover');

interface UseTvHandoverProps {
  isTVConnected: boolean;
  selectedSong: Song | null;
  remoteSong: SongMeta | null;
  currentView: string;
  playSongOnTV: (id: string, song: SongMeta, currentTime?: number) => Promise<unknown>;
  setRemoteSong: (song: SongMeta | null) => void;
  setCurrentView: (view: MelodiqView) => void;
}

/**
 * Moves a song that plays locally over to the TV. `switchLocalSongToTv` is also called when the
 * TV reports `TV_READY`; the effect covers a TV that was already connected, and clears the remote
 * song when the TV goes away.
 */
export function useTvHandover({
  isTVConnected,
  selectedSong,
  remoteSong,
  currentView,
  playSongOnTV,
  setRemoteSong,
  setCurrentView,
}: UseTvHandoverProps) {
  const switchLocalSongToTv = useCallback((): boolean => {
    if (!selectedSong || remoteSong) return false;
    const currentTime =
      (window as Window & { __melodiq_current_time?: number }).__melodiq_current_time || 0;
    playSongOnTV(selectedSong.id, selectedSong, currentTime);
    setRemoteSong(selectedSong as unknown as SongMeta);
    if (currentView === 'Session') setCurrentView('Home'); // The song now plays on the TV
    return true;
  }, [selectedSong, remoteSong, currentView, playSongOnTV, setRemoteSong, setCurrentView]);

  useEffect(() => {
    if (isTVConnected && selectedSong && !remoteSong) {
      log.debug('TV connected while playing locally, switching to TV...');
      switchLocalSongToTv();
    } else if (!isTVConnected && remoteSong) {
      setRemoteSong(null);
    }
  }, [isTVConnected, selectedSong, remoteSong, switchLocalSongToTv, setRemoteSong]);

  return switchLocalSongToTv;
}
