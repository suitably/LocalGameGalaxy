import React from 'react';
import { ScoreBoard } from '../ScoreBoard';
import { isOnScoreBoard, toScoreBoardRow } from '../logic/scoreBoardRanking';
import { liveScore } from '../logic/noteScoring';
import { type PlayerRuntime } from '../hooks/PlayerRuntime';

export interface SessionPauseOverlayProps {
  isPausedForScore: boolean;
  suppressResults?: boolean;
  players: PlayerRuntime[];
  onExit: (forceHome?: boolean) => void;
  onResume: () => void;
  setIsPausedForScore: (paused: boolean) => void;
  onChooseSinger?: () => void;
}

export const SessionPauseOverlay: React.FC<SessionPauseOverlayProps> = ({
  isPausedForScore,
  suppressResults = false,
  players,
  onExit,
  onResume,
  setIsPausedForScore,
  onChooseSinger,
}) => {
  if (!isPausedForScore || suppressResults) return null;

  const pausedPlayers = players
    .map((p) => toScoreBoardRow(p, liveScore(p.trackScores)))
    .filter((row) => isOnScoreBoard(row.config, row.score));

  return (
    <ScoreBoard
      players={pausedPlayers}
      onExit={(forceHome) => {
        setIsPausedForScore(false);
        onExit(forceHome);
      }}
      onResume={onResume}
      onChooseSinger={onChooseSinger}
    />
  );
};
