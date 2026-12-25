import { useState, useEffect, useRef, type RefObject } from 'react';
import { PlayerRuntime } from './PlayerRuntime';
import type { MelodiqParticipant } from '../../types';
import type { Song } from '../../db';
import type { SongWithNotes } from '../PitchVisualizer';
import type { SessionRole } from '../logic/sessionRole';
import type { MicRemotePeer, WebRTCMicManager } from '../../audio/WebRTCMicManager';
import { assignMicSlots, buildInitialConfigs, loadSessionInputs } from '../logic/sessionRoster';
import { useSessionOverrideSync } from './useSessionOverrideSync';
import { usePeerRosterSync } from './usePeerRosterSync';
import { usePeerSessionMessages } from './usePeerSessionMessages';
import { useBroadcastSongInfo } from './useHostSessionBroadcasts';
import { createLogger } from '../../../../lib/logger';

const log = createLogger('MelodiqSession');

/** Players from the stored (or overridden) session. Opens no microphone. */
function buildSessionPlayers(override?: MelodiqParticipant[] | null): PlayerRuntime[] {
  const { profiles, activeSession, micSlots } = loadSessionInputs(override);
  const session = assignMicSlots(activeSession, micSlots);
  if (!profiles || session.length === 0) {
    console.warn('No dynamic settings found, falling back to empty session.');
    return [];
  }
  const players = buildInitialConfigs(session, profiles).map((c) => new PlayerRuntime(c));
  log.debug('Initialized players:', players.length);
  return players;
}

interface UseSessionPlayersProps {
  manager: WebRTCMicManager | null;
  activePeers: MicRemotePeer[];
  parsedSong: SongWithNotes | null;
  song: Song;
  switchTrack: (playerIndex: number, trackIndex: number) => void;
  onExit: () => void;
  audioRef: RefObject<HTMLAudioElement | null>;
  vocalsRef?: RefObject<HTMLAudioElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  activeSessionOverride?: MelodiqParticipant[] | null;
  role: SessionRole;
  /** The song's `#START`. */
  startSec: number;
}

/** Owns the session's `players`; roster sync, phone messages and song info are delegated. */
export function useSessionPlayers({
  manager,
  activePeers,
  parsedSong,
  song,
  switchTrack,
  onExit,
  audioRef,
  vocalsRef,
  videoRef,
  activeSessionOverride,
  role,
  startSec,
}: UseSessionPlayersProps) {
  const [players, setPlayers] = useState(() => buildSessionPlayers(activeSessionOverride));
  const playersRef = useRef<PlayerRuntime[]>(players);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  // Local singers' mics are open while the session is mounted. StrictMode runs this twice on the
  // same players: `MicrophoneManager` cancels a start that a stop overtakes.
  useEffect(() => {
    for (const p of playersRef.current) {
      p.start().catch((e) => console.warn('[Session] Failed to start player mic:', e));
    }
    return () => {
      log.debug('Cleaning up players on unmount...');
      // Copy first: the ref may change while players stop
      for (const p of [...playersRef.current]) {
        p.stop().catch((e) => console.warn('Error stopping player:', e));
      }
    };
  }, []);

  useSessionOverrideSync({
    manager,
    activePeers,
    activeSessionOverride,
    role,
    setPlayers,
    playersRef,
  });
  usePeerRosterSync({ manager, activePeers, activeSessionOverride, setPlayers, playersRef });
  usePeerSessionMessages({
    manager,
    playersRef,
    setPlayers,
    switchTrack,
    onExit,
    audioRef,
    vocalsRef,
    videoRef,
    activeSessionOverride,
    startSec,
  });
  useBroadcastSongInfo({ manager, parsedSong, song, players });

  return { players, setPlayers, playersRef };
}
