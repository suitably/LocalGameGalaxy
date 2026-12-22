import { useEffect, useRef } from 'react';
import { recordPlayedSong } from '../../../modules/party';
import { parseGameUrlParams } from '../../../modules/sharing';
import type { Song, SongMeta } from '../db';

/** Hosting from a party room: every song that starts goes to the room's "played tonight" list. */
export function usePlayedTonightSong(isClient: boolean, song: Song | SongMeta | null): void {
  const songRef = useRef(song);
  useEffect(() => {
    songRef.current = song;
  }, [song]);

  const id = song?.id;
  useEffect(() => {
    const playing = songRef.current;
    const roomId = isClient ? null : parseGameUrlParams().get('room');
    if (roomId && id && playing) void recordPlayedSong(roomId, playing);
  }, [isClient, id]);
}
