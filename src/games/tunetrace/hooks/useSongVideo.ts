import { useRef, useState } from 'react';
import { searchYouTube, type YouTubeResult } from '../../../lib/companion/songDownloadApi';
import { isCompanionEnabled } from '../../../lib/companion/songScoresApi';
import { answerOnDevice, isDeviceSongHost } from '../../../lib/deviceSongs';
import { searchText, songVideos, videosInDecks } from '../logic/alternatives';
import type { Deck, Song } from '../logic/types';
import { useSongPlayer } from './useSongPlayer';

/** The Android app searches YouTube itself, as in Melodiq; elsewhere the user's own server does. */
const search = async (query: string): Promise<YouTubeResult[]> => {
  if (isDeviceSongHost()) {
    const path = `/api/youtube/search?${new URLSearchParams({ q: query })}`;
    return (await answerOnDevice(path, {})) as YouTubeResult[];
  }
  return isCompanionEnabled() ? searchYouTube(query) : [];
};

/** A website alone cannot search YouTube, so without app or server there is nothing more to try. */
const searchOnline = async (song: Song): Promise<string[]> => {
  try {
    return songVideos(await search(searchText(song)));
  } catch {
    return [];
  }
};

/**
 * Plays a song. When its video cannot be played here (blocked in the country, removed, not
 * embeddable), the next one is tried: from the other decks, then from a search.
 */
export function useSongVideo(song: Song, decks: readonly Deck[]) {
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

  const player = useSongPlayer(videoId, () => void tryNext());
  return { ...player, status: searching ? ('loading' as const) : player.status };
}
