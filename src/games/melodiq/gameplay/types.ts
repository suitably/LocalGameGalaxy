import { type Song } from '../db';
import { type PassiveGameState, type MelodiqParticipant } from '../types';
import type { SingerSetup } from '../hooks/useSingerSetup';
import type { ScoreBoardPlayer } from './logic/scoreBoardRanking';

export interface MelodiqSessionHandle {
  togglePlay: () => void;
  isPlaying: boolean;
  getDuration: () => number;
  getCurrentTime: () => number;
  finishSong: () => void;
  isFinished: boolean;
  pauseForScore: () => void;
  resumeFromScore: () => void;
  isPausedForScore: boolean;
  handleNext: () => boolean;
}

export interface MelodiqSessionProps {
  song: Song;
  initialTime?: number;
  onExit: (forceHome?: boolean) => void;
  onMinimize?: () => void;
  /** Mounted and playing, but hidden behind another view: no keyboard shortcuts, no drawing. */
  isMinimised?: boolean;
  /** The GlobalHeader above names the song and its back arrow minimises (not on the TV route). */
  hasHeader?: boolean;
  onPlaybackUpdate?: (state: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    progress: number;
  }) => void;
  showDebugOverlay?: boolean;
  showDevSlider?: boolean;
  showMicStatus?: boolean;
  isTVMode?: boolean;
  muteAudio?: boolean;
  isPassive?: boolean;
  passiveState?: PassiveGameState | null;
  /** Passive TV: the host's scoreboard rows (records, history); live scores are the fallback. */
  passiveResults?: ScoreBoardPlayer[];
  activeSessionOverride?: MelodiqParticipant[] | null;
  suppressResults?: boolean;
  uiScale?: number;
  isClient?: boolean;
  clientDeviceId?: string;
  /** Host only: a TV shows the stage, so this device keeps every pitch lane as its controller. */
  hasTv?: boolean;
  /** Host: how a song nobody would be scored in gets a singer; without it nobody is asked. */
  singerSetup?: SingerSetup;
  /** On-stage play/pause; defaults to the session's own toggle (a phone client sends a command instead). */
  onRequestTogglePlay?: () => void;
  /** On-stage "next"; the button is hidden without it. */
  onRequestNext?: () => void;
  /** Host: true while the score board waits (paused after "next", or the song ended); false on unmount. */
  onScoreWaitingChange?: (waiting: boolean) => void;
}
