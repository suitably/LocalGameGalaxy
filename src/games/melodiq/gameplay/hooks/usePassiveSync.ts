import { useEffect, useRef } from 'react';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import { type PlayerRuntime } from './PlayerRuntime';
import { type PassiveGameState } from '../../types';
import { type ScoreDisplayHandle } from '../ScoreDisplay';
import { isAutoplayBlocked } from '../logic/autoplayPolicy';
import {
  applyPassiveSingerState,
  isOwnSinger,
  PASSIVE_PLAY_RETRY_MS,
  reconcilePassiveRoster,
  shouldRetryPassivePlay,
} from '../logic/passivePlayback';
import {
  LOCAL_PITCH_EVENT,
  TV_GAME_STATE_EVENT,
  type LocalPitchEvent,
  type TvGameStateEvent,
} from '../logic/windowEvents';
import { createRemoteClock } from '../logic/remoteClock';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';
import {
  correctDrift,
  type DriftDirection,
  FOLLOWER_DRIFT_POLICY,
  smoothDrift,
} from '../logic/mediaDrift';

/** Shortest time between two corrective seeks of a passive screen's media. */
const FOLLOWER_SEEK_COOLDOWN_MS = 1500;
/** A paused passive screen is put on the host's position when it is further off than this. */
const RESUME_ALIGN_SEC = 0.02;
/** WebRTC data channel on a LAN; the phone has no audio of its own to measure against. */
const PHONE_TRANSPORT_SEC = 0.02;
/** The phone's lyric clock is re-set when it is further from the host's than this. */
const PHONE_CLOCK_TOLERANCE_SEC = 0.03;

interface UsePassiveSyncProps {
  role: SessionRole;
  passiveState: PassiveGameState | null;
  /** This phone's device id (client only): finds its own singer. */
  clientDeviceId?: string;
  players: PlayerRuntime[];
  setPlayers: React.Dispatch<React.SetStateAction<PlayerRuntime[]>>;
  playersRef: React.RefObject<PlayerRuntime[]>;
  scoreDisplayRef: React.RefObject<ScoreDisplayHandle | null>;
  audioRef: React.RefObject<HTMLAudioElement | null>;

  isPlayingRef: React.RefObject<boolean>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setIsFinished: React.Dispatch<React.SetStateAction<boolean>>;
  setIsPausedForScore: React.Dispatch<React.SetStateAction<boolean>>;
  setPassivePlayBlocked: React.Dispatch<React.SetStateAction<boolean>>;
  /** Loads this screen's audio again if it failed (`useAudioFailure`). */
  reloadFailedAudio: () => void;
  virtualTimeRef: React.RefObject<number>;
}

export function usePassiveSync({
  role,
  passiveState,
  clientDeviceId,
  setPlayers,
  playersRef,
  scoreDisplayRef,
  audioRef,

  isPlayingRef,
  setIsPlaying,
  setIsFinished,
  setIsPausedForScore,
  setPassivePlayBlocked,
  reloadFailedAudio,
  virtualTimeRef,
}: UsePassiveSyncProps) {
  const { isPassive, isClient } = sessionFlags(role);
  const nextPlayAttemptRef = useRef(0);
  const hostClockRef = useRef(createRemoteClock());
  const lastFollowerSeekRef = useRef(0);
  const followerDriftRef = useRef<number | null>(null);
  const followerDirectionRef = useRef<DriftDirection>(0);
  const reloadFailedAudioRef = useRef(reloadFailedAudio);
  useEffect(() => {
    reloadFailedAudioRef.current = reloadFailedAudio;
  });

  useEffect(() => {
    if (!isPassive) return;

    const handleGameState = (passiveState: PassiveGameState) => {
      if (!passiveState) return;

      const remotePlayers = passiveState.players || [];
      const newPlayers = reconcilePassiveRoster(playersRef.current || [], remotePlayers);
      if (newPlayers) {
        setPlayers(newPlayers);
        playersRef.current = newPlayers;
      }

      remotePlayers.forEach((pState) => {
        const rt = playersRef.current?.find((p) => p.config.id === pState.id);
        if (rt) {
          const hit = applyPassiveSingerState(rt, pState);
          if (hit) {
            scoreDisplayRef.current?.triggerHit(pState.id, hit.rating, pState.combo, hit.score);
          }
        }
      });

      const now = Date.now();
      // The host's song position, free of transport jitter (see remoteClock.ts)
      const perfNow = performance.now();
      const hostClock = hostClockRef.current;
      hostClock.update(passiveState.currentTime, passiveState.isPlaying, perfNow);
      const hostTime = hostClock.now(perfNow);
      // The instrumental only: stem and video follow it (useLocalMediaSync), so an audio resync
      // does not also make the video (e.g. YouTube) seek and rebuffer.
      const seekAll = (time: number) => {
        if (audioRef.current) audioRef.current.currentTime = time;
      };
      const retryPlay =
        !isClient &&
        shouldRetryPassivePlay(
          passiveState.isPlaying,
          audioRef.current,
          now,
          nextPlayAttemptRef.current,
        );
      if (passiveState.isPlaying !== isPlayingRef.current || retryPlay) {
        const hostResumed = passiveState.isPlaying && !isPlayingRef.current;
        nextPlayAttemptRef.current = now + PASSIVE_PLAY_RETRY_MS;
        // Immediately update ref to prevent duplicate trigger loops
        if (isPlayingRef.current !== undefined) {
          (isPlayingRef as React.MutableRefObject<boolean>).current = passiveState.isPlaying;
        }

        if (passiveState.isPlaying) {
          // "Try again" on the host is the only way to retry here: a TV has no buttons (#1466)
          if (hostResumed) reloadFailedAudioRef.current();
          // Paused media seeks for free: start exactly where the host is, stems included
          if (
            audioRef.current &&
            Math.abs(audioRef.current.currentTime - hostTime) > RESUME_ALIGN_SEC
          ) {
            seekAll(hostTime);
          }
          const tryPlay = async () => {
            setIsPlaying(true);
            try {
              if (audioRef.current) await audioRef.current.play();
              setPassivePlayBlocked(false);
            } catch (e: unknown) {
              console.warn('[Session] Passive play failed:', e instanceof Error ? e.name : e);
              // A tap on this screen helps only here: a phone plays no audio, and while the host
              // is paused the tap would start the song on this screen alone
              if (!isClient && isPlayingRef.current && isAutoplayBlocked(e)) {
                setPassivePlayBlocked(true);
              }
            }
          };
          tryPlay();
        } else {
          audioRef.current?.pause(); // stem and video follow (useLocalMediaSync)
          setIsPlaying(false);
          setPassivePlayBlocked(false);
        }
      }

      setIsFinished((prev) => (passiveState.isFinished !== prev ? passiveState.isFinished : prev));
      setIsPausedForScore((prev) =>
        passiveState.isPausedForScore !== prev ? passiveState.isPausedForScore : prev,
      );

      // The host's clock scores the singers, this screen's audio is what they hear: keep the
      // audio on the host's position with small rate changes, and seek only when far off.
      const audio = audioRef.current;
      if (!isClient && audio) {
        const following =
          passiveState.isPlaying && isPlayingRef.current && !audio.paused && !audio.seeking;
        if (!following) {
          followerDriftRef.current = null;
          followerDirectionRef.current = 0;
          if (audio.playbackRate !== 1 && !passiveState.isPlaying) audio.playbackRate = 1;
        } else {
          const rawDrift = hostTime - audio.currentTime;
          // Smoothing filters transport and read jitter; a real jump shows at once
          const jumped = Math.abs(rawDrift) > FOLLOWER_DRIFT_POLICY.seekAboveSec;
          const drift = jumped ? rawDrift : smoothDrift(followerDriftRef.current, rawDrift, 0.1);
          followerDriftRef.current = drift;
          const correction = correctDrift(
            drift,
            1,
            FOLLOWER_DRIFT_POLICY,
            followerDirectionRef.current,
          );
          if (correction.kind === 'rate') {
            followerDirectionRef.current = correction.direction;
            if (audio.playbackRate !== correction.rate) audio.playbackRate = correction.rate;
          } else if (perfNow - lastFollowerSeekRef.current > FOLLOWER_SEEK_COOLDOWN_MS) {
            lastFollowerSeekRef.current = perfNow;
            followerDriftRef.current = null;
            followerDirectionRef.current = 0;
            if (audio.playbackRate !== 1) audio.playbackRate = 1;
            seekAll(hostTime);
          }
        }
      }

      if (isClient) {
        // The phone plays no audio; its lyrics run on the estimated host clock.
        const estimatedHostTime = hostTime + PHONE_TRANSPORT_SEC;
        const drift = Math.abs(virtualTimeRef.current! - estimatedHostTime);
        if (!isPlayingRef.current || drift > PHONE_CLOCK_TOLERANCE_SEC) {
          (virtualTimeRef as React.MutableRefObject<number>).current = estimatedHostTime;
        }
      }
    };

    if (passiveState) {
      handleGameState(passiveState);
    }

    const onEvent = (e: Event) => handleGameState((e as TvGameStateEvent).detail);
    window.addEventListener(TV_GAME_STATE_EVENT, onEvent);
    return () => window.removeEventListener(TV_GAME_STATE_EVENT, onEvent);
  }, [isPassive, isClient]);

  // Sync local pitch directly from PhoneClientEngine (bypassing network latency for the local cursor)
  useEffect(() => {
    if (!isClient) return;

    let myName = 'Phone';
    const storedProfile = storage.get(STORAGE_KEYS.CLIENT_PROFILE);
    if (storedProfile) {
      try {
        const parsed = JSON.parse(storedProfile);
        if (parsed.name) myName = parsed.name;
      } catch {
        // Malformed stored profile: keep the default name 'Phone'
      }
    }

    const handleLocalPitch = (e: Event) => {
      const { pitch } = (e as LocalPitchEvent).detail;
      playersRef.current?.forEach((rt) => {
        if (isOwnSinger(rt, { deviceId: clientDeviceId, name: myName })) {
          rt.pitchRef.current = pitch;
        }
      });
    };

    window.addEventListener(LOCAL_PITCH_EVENT, handleLocalPitch);
    return () => window.removeEventListener(LOCAL_PITCH_EVENT, handleLocalPitch);
  }, [isClient, playersRef, clientDeviceId]);
}
