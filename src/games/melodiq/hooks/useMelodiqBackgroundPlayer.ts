import { useLocation } from 'react-router-dom';
import { useRegisterBackgroundPlayer } from '../../../context/backgroundPlayerCore';
import { useRouteActive } from '../../../context/routeActiveContext';
import type { Song, SongMeta } from '../db';

/**
 * While Melodiq is kept alive behind another page (#888) and a song is active, offers that song
 * and its controls to the header's background player (#890).
 */
export function useMelodiqBackgroundPlayer(
  song: Song | SongMeta | null,
  isPlaying: boolean,
  onTogglePlay: () => void,
  onNext: () => void,
): void {
  const routeActive = useRouteActive();
  // Inside `KeepAliveGames` this is the location of Melodiq's last visit, with its query
  const { pathname, search } = useLocation();

  useRegisterBackgroundPlayer(
    'melodiq',
    song && !routeActive
      ? {
          source: 'Melodiq',
          title: song.title,
          subtitle: song.artist,
          isPlaying,
          path: pathname + search,
        }
      : null,
    { onTogglePlay, onNext },
  );
}
