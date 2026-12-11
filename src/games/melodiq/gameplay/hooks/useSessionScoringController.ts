import { useRef, useState, useMemo } from 'react';
import { type PlayerRuntime } from './PlayerRuntime';
import { type ScoreDisplayHandle } from '../ScoreDisplay';
import { type SongWithNotes } from '../PitchVisualizer';
import { type PassiveGameState, type ActivePlayer } from '../../types';
import { useScoringEngine } from './useScoringEngine';
import { useStackedStage } from './useStackedStage';
import { usePhoneScreen } from './usePhoneScreen';
import { computeGridLayout, filterVisiblePlayers, laneScope } from '../logic/stageLanes';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';

export { computeGridLayout, filterVisiblePlayers };

export interface UseSessionScoringControllerOptions {
  players: PlayerRuntime[];
  ready: boolean;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  virtualTimeRef: React.RefObject<number>;
  isPlayingRef: React.RefObject<boolean>;
  parsedSong: SongWithNotes | null;
  goldenNoteMultiplier?: number;
  isPassive?: boolean;
  passiveState?: PassiveGameState | null;
  isClient?: boolean;
  duration: number;
  micLatency?: number;
  onPlaybackUpdate?: (state: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    progress: number;
  }) => void;
  activeSessionOverride?: ActivePlayer[] | null;
  clientDeviceId?: string;
  customLayouts?: Record<number, string>;
  /** A TV shows the stage; this device only controls it. */
  hasTv?: boolean;
  isTVMode?: boolean;
}

export function useSessionScoringController({
  players,
  ready,
  audioRef,
  vocalsRef,
  videoRef,
  virtualTimeRef,
  isPlayingRef,
  parsedSong,
  goldenNoteMultiplier = 2.0,
  isPassive = false,
  passiveState,
  isClient = false,
  duration,
  micLatency = 0,
  onPlaybackUpdate,
  activeSessionOverride = null,
  clientDeviceId,
  customLayouts,
  hasTv = false,
  isTVMode = false,
}: UseSessionScoringControllerOptions) {
  const scoreDisplayRef = useRef<ScoreDisplayHandle>(null);
  const progressLineRef = useRef<HTMLDivElement>(null);
  const [devPitchOverride, setDevPitchOverride] = useState<number | null>(null);

  const activeParticipantKeys = useMemo(() => {
    const session =
      activeSessionOverride || storage.getJson<ActivePlayer[]>(STORAGE_KEYS.ACTIVE_SESSION, []);
    const keys = new Set<string>();
    if (Array.isArray(session)) {
      session.forEach((p: ActivePlayer) => {
        if (p.profileId) keys.add(p.profileId);
        if (p.deviceId) keys.add(p.deviceId);
      });
    }
    return keys;
  }, [activeSessionOverride]);

  useScoringEngine({
    players,
    ready,
    audioRef,
    vocalsRef,
    videoRef,
    scoreDisplayRef,
    progressLineRef,
    isPlayingRef,
    parsedSong,
    goldenNoteMultiplier,
    devPitchOverride,
    isPassive,
    passiveState,
    isClient,
    _duration: duration,
    micLatency,
    onPlaybackUpdate,
    virtualTimeRef,
  });

  const isPhone = usePhoneScreen();
  const visiblePlayers = useMemo(() => {
    const scope = laneScope({
      isClient,
      clientDeviceId,
      isPhone,
      hasTv,
      isMirror: isTVMode || (isPassive && !isClient),
    });
    return filterVisiblePlayers(players, activeParticipantKeys, scope, customLayouts);
  }, [
    players,
    activeParticipantKeys,
    isClient,
    clientDeviceId,
    isPhone,
    hasTv,
    isTVMode,
    isPassive,
    customLayouts,
  ]);

  const stacked = useStackedStage();
  const gridLayout = useMemo(() => {
    return computeGridLayout(visiblePlayers.length, customLayouts, stacked);
  }, [visiblePlayers.length, customLayouts, stacked]);

  return {
    scoreDisplayRef,
    progressLineRef,
    devPitchOverride,
    setDevPitchOverride,
    visiblePlayers,
    gridLayout,
    activeParticipantKeys,
  };
}
