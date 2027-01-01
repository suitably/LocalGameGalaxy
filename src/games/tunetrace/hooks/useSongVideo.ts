import { useRef, useState } from 'react';
import { searchText, songVideos, videosInDecks } from '../logic/alternatives';
import type { Deck, Song } from '../logic/types';
import { canSearchVideos, searchVideos } from '../logic/youtubeSearch';
import { useSongPlayer } from './useSongPlayer';

/** A website alone cannot search YouTube, so without app or server there is nothing more to try. */
const searchOnline = async (song: Song): Promise<string[]> => {
  if (!canSearchVideos()) return [];
  try {
    return songVideos(await searchVideos(searchText(song)));
  } catch {
    return [];
  }
};

/**
 * Plays a song. When its video cannot be played here (blocked in the country, removed, not
 * embeddable), the next one is tried: from the other decks, then from a search. `clipSeconds` as in
 * `useSongPlayer`.
 */
export function useSongVideo(song: Song, decks: readonly Deck[], clipSeconds = 0) {
  const [videoId, setVideoId] = useState(song.youtubeId);
  const [searching, setSearching] = useState(false);
  const tried = useRef(new Set<string>());
  /** Search results, once somebody searched. */
  const found = useRef<string[] | null>(null);

  const tryNext = async () => {
    tried.current.add(videoId);
    const untried = (ids: readonly string[]) => ids.find((id) => !tried.current.has(id));
    let next = untried(videosInDecks(song, decks));
    if (!next) {
      setSearching(true);
      found.current ??= await searchOnline(song);
      next = untried(found.current);
      setSearching(false);
    }
    if (next) setVideoId(next);
  };

  const player = useSongPlayer(videoId, () => void tryNext(), clipSeconds);
  return { ...player, status: searching ? ('loading' as const) : player.status };
}
