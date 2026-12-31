import { useState } from 'react';
import type { Song } from '../logic/types';

/** What the user types about a song, starting from `song`. */
export function useSongForm(song: Song) {
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [year, setYear] = useState(song.year ?? '');
  const [videoId, setVideoId] = useState(song.youtubeId);
  const edited: Song = {
    ...song,
    title: title.trim(),
    artist: artist.trim(),
    year: year.trim() || undefined,
    youtubeId: videoId,
  };
  return {
    fields: { title, artist, year, videoId, setTitle, setArtist, setYear, setVideoId },
    /** The video from before, or an empty text. */
    current: song.youtubeId,
    edited,
    isWrongYear: !/^(\d{4})?$/.test(year.trim()),
    /** A new card needs a year, and the lists know no others. */
    hasListYear: /^[12]\d{3}$/.test(year.trim()),
  };
}

export type SongForm = ReturnType<typeof useSongForm>;
