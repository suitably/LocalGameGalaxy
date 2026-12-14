import { useRef, useState, useMemo } from 'react';
import { type PlayerRuntime } from './PlayerRuntime';
import { type ScoreDisplayHandle } from '../ScoreDisplay';
import { type SongWithNotes } from '../PitchVisualizer';
import { type PassiveGameState, type MelodiqParticipant } from '../../types';
import { useScoringEngine } from './useScoringEngine';
import { useStackedStage } from './useStackedStage';
import { usePhoneScreen } from './usePhoneScreen';
import { computeGridLayout, filterVisiblePlayers, laneScope } from '../logic/stageLanes';
import { loadStartingSingers } from '../../logic/lastSingers';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';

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
  /** Who this screen is (host, TV mirror or phone client). */
  role: SessionRole;
  passiveState?: PassiveGameState | null;
  duration: number;
  micLatency?: number;
  onPlaybackUpdate?: (state: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    progress: number;
  }) => void;
  activeSessionOverride?: MelodiqParticipant[] | null;
  clientDeviceId?: string;
  customLayouts?: Record<number, string>;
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
  role,
  passiveState,
  duration,
  micLatency = 0,
  onPlaybackUpdate,
  activeSessionOverride = null,
  clientDeviceId,
  customLayouts,
}: UseSessionScoringControllerOptions) {
  const { isClient, isMirror, hostHasTv } = sessionFlags(role);
  const scoreDisplayRef = useRef<ScoreDisplayHandle>(null);
  const progressLineRef = useRef<HTMLDivElement>(null);
  const [devPitchOverride, setDevPitchOverride] = useState<number | null>(null);

  const activeParticipantKeys = useMemo(() => {
    const session = activeSessionOverride || loadStartingSingers();
    const keys = new Set<string>();
    if (Array.isArray(session)) {
      session.forEach((p: MelodiqParticipant) => {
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
    role,
    passiveState,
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
      hasTv: hostHasTv,
      isMirror,
    });
    return filterVisiblePlayers(players, activeParticipantKeys, scope, customLayouts);
  }, [
    players,
    activeParticipantKeys,
    isClient,
    clientDeviceId,
    isPhone,
    hostHasTv,
    isMirror,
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
