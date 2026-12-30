import { useCallback, useRef } from 'react';
import { PlayerRuntime } from './PlayerRuntime';
import { type Song } from '../../db';
import { sortByScoreDesc } from '../../../../lib/utils/ranking';
import { isOnScoreBoard, type ScoreBoardPlayer } from '../logic/scoreBoardRanking';
import { totalScore as sumTrackScores } from '../logic/noteScoring';
import { isPersonalBest } from '../logic/personalBest';
import { addPlayerScore, getPlayerScores } from '../../logic/melodiqRepository';
import { callTvSongEnded } from '../../logic/playbackActions';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';
import { createLogger } from '../../../../lib/logger';
import { reportStorageWriteFailure } from '../../../../lib/storageWriteFailure';

const log = createLogger('MelodiqSession');

/** One scoreboard row of the session just ended. */
export type SessionResult = ScoreBoardPlayer;

interface UseSessionEndProps {
  playersRef: React.RefObject<PlayerRuntime[]>;
  song: Song;
  setResults: React.Dispatch<React.SetStateAction<SessionResult[]>>;
  setIsFinished: React.Dispatch<React.SetStateAction<boolean>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** A passive screen (TV, follower) only shows what the host sends: it builds no results. */
  role: SessionRole;
}

export function useSessionEnd({
  playersRef,
  song,
  setResults,
  setIsFinished,
  setIsPlaying,
  videoRef,
  role,
}: UseSessionEndProps) {
  const { isPassive, tvLayout } = sessionFlags(role);
  /** A host session plays its song once: a second "next" while the scores are saved adds no entry. */
  const hasEndedRef = useRef(false);
  const handleSongEnd = useCallback(async () => {
    log.debug('Song ended, showing scoreboard');

    const now = new Date();
    const currentResults: SessionResult[] = [];
    const isoDate = now.toISOString();

    if (!playersRef.current || (hasEndedRef.current && !isPassive)) return;
    hasEndedRef.current = true;

    for (const p of isPassive ? [] : playersRef.current) {
      const totalScore = sumTrackScores(p.trackScores);
      p.score = totalScore;

      if (!isOnScoreBoard(p.config, totalScore)) continue;

      // Phone singers get no history entry: neither the host nor the phone stores one. A singer
      // whose microphone never opened gets none either: the 0 points say nothing (#1468).
      if (p.config.isRemote || p.micFailure) {
        currentResults.push({
          config: p.config,
          score: totalScore,
          history: [],
          isNewRecord: false,
          isRemote: !!p.config.isRemote,
        });
      } else {
        let stored = false;
        try {
          const earlierScores = await getPlayerScores(song.id, p.config.id);
          await addPlayerScore({
            songId: song.id,
            profileId: p.config.id,
            score: totalScore,
            date: isoDate,
          });
          stored = true;

          const allScores = await getPlayerScores(song.id, p.config.id);

          const sorted = sortByScoreDesc(allScores, (s) => s.score);
          const isRecord = isPersonalBest(totalScore, earlierScores);

          currentResults.push({
            config: p.config,
            score: totalScore,
            history: sorted,
            isNewRecord: isRecord,
            isRemote: false,
            loadingHistory: false,
          });
        } catch (e) {
          console.error('Failed to save score', e);
          if (!stored) reportStorageWriteFailure('melodiq score', e);
          currentResults.push({
            config: p.config,
            score: totalScore,
            history: [],
            isNewRecord: false,
            isRemote: false,
          });
        }
      }
    }

    if (!isPassive) setResults(currentResults);
    setIsFinished(true);
    setIsPlaying(false);
    if (videoRef.current) videoRef.current.pause();

    if (tvLayout) {
      callTvSongEnded();
    }
  }, [song.id, playersRef, setResults, setIsFinished, setIsPlaying, videoRef, tvLayout, isPassive]);

  return { handleSongEnd };
}
