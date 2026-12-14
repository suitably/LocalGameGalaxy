import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useRoomEvents } from '../../../modules/room-game/useRoomEvents';
import type { SongMeta } from '../db';
import {
  outcomeMessageKey,
  REQUEST_REPLY_TIMEOUT_MS,
  REQUEST_SENT_KEY,
} from '../logic/songRequestFeedback';
import { parseSongRequestResult } from '../logic/songRequestOutcome';
import { MELODIQ_GAME_KEY, usePhoneRoom } from './useMelodiqRoomTransport';

/**
 * Phone side of a song request: `track(song)` after sending `queue.select_song`. The host's
 * `queue.select_result` addressed to this phone shows the matching text; without an answer in
 * `REQUEST_REPLY_TIMEOUT_MS` the neutral "request sent" text shows. One request is tracked at a
 * time (a newer one replaces it); the timer is cleared on unmount.
 */
export function useSongRequestFeedback(
  setFeedbackMessage: (msg: string | null) => void,
): (song: SongMeta) => void {
  const { t } = useTranslation();
  const room = usePhoneRoom();
  const pending = useRef<{ song: SongMeta; timer: ReturnType<typeof setTimeout> } | null>(null);

  const clear = useCallback(() => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
  }, []);
  useEffect(() => clear, [clear]);

  useRoomEvents<unknown>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: !!room,
    onEvent: (event) => {
      const result = parseSongRequestResult(event);
      const current = pending.current;
      if (!result || result.to !== room?.selfId || current?.song.id !== result.songId) return;
      clear();
      setFeedbackMessage(t(outcomeMessageKey(result.outcome), { title: current.song.title }));
    },
  });

  return useCallback(
    (song: SongMeta) => {
      clear();
      const timer = setTimeout(() => {
        pending.current = null;
        setFeedbackMessage(t(REQUEST_SENT_KEY, { title: song.title }));
      }, REQUEST_REPLY_TIMEOUT_MS);
      pending.current = { song, timer };
    },
    [clear, setFeedbackMessage, t],
  );
}
