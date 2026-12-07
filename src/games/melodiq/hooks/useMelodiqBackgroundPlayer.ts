import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useRegisterBackgroundPlayer } from '../../../context/backgroundPlayerCore';
import { useRouteActive } from '../../../context/routeActiveContext';
import type { Song, SongMeta } from '../db';

/**
 * While Melodiq is kept alive behind another page (#888) and a song is active, offers that song
 * and its controls to the header's background player (#890); the host passes its song, a phone
 * null. While the score board waits (paused after "next", or the song ended) the panel says
 * where it is (#913). Returns the session's `onScoreWaitingChange`.
 */
export function useMelodiqBackgroundPlayer(
  song: Song | SongMeta | null,
  isPlaying: boolean,
  isTVConnected: boolean,
  onTogglePlay: () => void,
  onNext: () => void,
): (waiting: boolean) => void {
  const { t } = useTranslation();
  const routeActive = useRouteActive();
  const [scoreWaiting, setScoreWaiting] = useState(false);
  // Inside `KeepAliveGames` this is the location of Melodiq's last visit, with its query
  const { pathname, search } = useLocation();

  const notice = !scoreWaiting
    ? undefined
    : t(isTVConnected ? 'melodiq.background_score_on_tv' : 'melodiq.background_score_waiting');

  useRegisterBackgroundPlayer(
    'melodiq',
    song && !routeActive
      ? {
          source: 'Melodiq',
          title: song.title,
          subtitle: song.artist,
          isPlaying,
          notice,
          path: pathname + search,
        }
      : null,
    { onTogglePlay, onNext },
  );

  return setScoreWaiting;
}
