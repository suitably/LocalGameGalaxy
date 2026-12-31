import { useCallback } from 'react';
import type { SongWithNotes } from '../PitchVisualizer';
import { pauseMedia } from '../logic/askedPlayback';
import { totalScore } from '../logic/noteScoring';
import { isSongSungOut } from '../logic/songSungOut';
import type { PlayerRuntime } from './PlayerRuntime';
import { notesOfTrack } from './scoringEngineTypes';

const ULTRASTAR_BEAT_DIVISOR = 4;

interface UseSessionNextArgs {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  playersRef: React.RefObject<PlayerRuntime[]>;
  parsedSong: SongWithNotes | null;
  micLatency: number;
  isFinished: boolean;
  isPausedForScore: boolean;
  /** Pauses for the score board; false when a board is up already and the next song may start. */
  pauseForNext: () => boolean;
  handleSongEnd: () => Promise<void>;
}

/**
 * "Next" during a song: ends it when only the outro is left, so the scores are stored and the TV
 * gets the results (#1469), else pauses for the score board. True when the session handled it.
 */
export function useSessionNext({
  audioRef,
  vocalsRef,
  videoRef,
  playersRef,
  parsedSong,
  micLatency,
  isFinished,
  isPausedForScore,
  pauseForNext,
  handleSongEnd,
}: UseSessionNextArgs) {
  return useCallback((): boolean => {
    const audio = audioRef.current;
    if (isFinished || isPausedForScore || !audio || !parsedSong) return pauseForNext();

    const singers = (playersRef.current ?? []).map((p) => ({
      config: p.config,
      score: totalScore(p.trackScores),
      notes: notesOfTrack(parsedSong, p.trackIndex),
    }));
    const isSungOut = isSongSungOut(singers, {
      songTimeMs: audio.currentTime * 1000,
      hostMicLatencyMs: micLatency,
      gapMs: parsedSong.gap || 0,
      beatDurationMs: 60000 / ((parsedSong.bpm || 120) * ULTRASTAR_BEAT_DIVISOR),
    });
    if (!isSungOut) return pauseForNext();

    // `handleSongEnd` sets `isPlaying` together with `isFinished`, as at the end of the audio
    for (const media of [audio, vocalsRef.current, videoRef.current]) pauseMedia(media);
    void handleSongEnd();
    return true;
  }, [
    audioRef,
    vocalsRef,
    videoRef,
    playersRef,
    parsedSong,
    micLatency,
    isFinished,
    isPausedForScore,
    pauseForNext,
    handleSongEnd,
  ]);
}
