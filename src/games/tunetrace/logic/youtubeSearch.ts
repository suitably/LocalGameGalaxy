/**
 * Searches YouTube with the Android app or the user's own server [ID: GAME-TUNETRACE-SEARCH]
 *
 * YouTube does not answer a website: its pages and its search send no CORS header and cannot be
 * shown in a frame. A browser without a server can only open YouTube's own search page.
 */
import { searchYouTube, type YouTubeResult } from '../../../lib/companion/songDownloadApi';
import { answerOnDevice, hasSongBackend, isDeviceSongHost } from '../../../lib/deviceSongs';

/** Only a server somebody entered or paired counts; the default address is a guess. */
export const canSearchVideos = (): boolean => hasSongBackend();

export async function searchVideos(query: string): Promise<YouTubeResult[]> {
  if (!isDeviceSongHost()) return searchYouTube(query);
  const path = `/api/youtube/search?${new URLSearchParams({ q: query })}`;
  return (await answerOnDevice(path, {})) as YouTubeResult[];
}
