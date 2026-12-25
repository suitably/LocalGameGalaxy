import { useState, useEffect, useCallback } from 'react';
import db, { type SongMeta } from '../db';
import { type UserProfile } from '../types';
import { sortByScoreDesc } from '../../../lib/utils/ranking';

export interface HistorySession {
  id: string; // generated id like `${date}-${songId}`
  date: string;
  songId: string;
  song?: SongMeta;
  players: {
    profileId: string;
    score: number;
    profile?: UserProfile;
  }[];
}

/** All stored scores as sessions (newest first), players by score (highest first). */
export async function loadHistorySessions(
  songs: SongMeta[],
  profiles: UserProfile[],
): Promise<HistorySession[]> {
  const allScores = await db.scores.toArray();
  // Looked up once per score: both lists can be thousands long
  const songsById = new Map(songs.map((s) => [s.id, s]));
  const profilesById = new Map(profiles.map((p) => [p.id, p]));

  // Group by date and songId
  const grouped = new Map<string, HistorySession>();

  for (const score of allScores) {
    const key = `${score.date}-${score.songId}`;

    if (!grouped.has(key)) {
      grouped.set(key, {
        id: key,
        date: score.date,
        songId: score.songId,
        song: songsById.get(score.songId),
        players: [],
      });
    }

    const session = grouped.get(key)!;
    session.players.push({
      profileId: score.profileId,
      score: score.score,
      profile: profilesById.get(score.profileId),
    });
  }

  // Convert to array and sort by date descending
  const sortedHistory = Array.from(grouped.values()).sort((a, b) => {
    return new Date(b.date).getTime() - new Date(a.date).getTime();
  });

  // Sort players in each session by score descending
  sortedHistory.forEach((session) => {
    session.players = sortByScoreDesc(session.players, (p) => p.score);
  });

  return sortedHistory;
}

/** `enabled: false` reads nothing: the drawer stays mounted while it is closed. */
export function useHistory(songs: SongMeta[], profiles: UserProfile[], enabled = true) {
  const [history, setHistory] = useState<HistorySession[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // New songs or profiles reload: flagged during render, the effect below only fetches (#846)
  const [loadedSongs, setLoadedSongs] = useState(songs);
  const [loadedProfiles, setLoadedProfiles] = useState(profiles);
  if (loadedSongs !== songs || loadedProfiles !== profiles) {
    setLoadedSongs(songs);
    setLoadedProfiles(profiles);
    setIsLoading(true);
  }

  const fetchHistory = useCallback(
    () =>
      loadHistorySessions(songs, profiles)
        .then(setHistory, (e: unknown) => console.error('Failed to load history:', e))
        .finally(() => setIsLoading(false)),
    [songs, profiles],
  );

  useEffect(() => {
    if (enabled) fetchHistory();
  }, [enabled, fetchHistory]);

  const refreshHistory = useCallback(async () => {
    setIsLoading(true);
    await fetchHistory();
  }, [fetchHistory]);

  return { history, isLoading, refreshHistory };
}
