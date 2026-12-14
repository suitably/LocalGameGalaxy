import { PlayerRuntime } from '../hooks/PlayerRuntime';
import { applySungSegments } from '../../logic/hostStateStream';
import type { PassivePlayerState } from '../../types';

/** How long a passive screen waits before asking its media to play again, e.g. after a block. */
export const PASSIVE_PLAY_RETRY_MS = 1000;

/**
 * A passive screen plays when the host's `isPlaying` changes, but that moment can pass before its
 * media exists: a TV joining a running song mounts its `<audio>` only after loading. So while the
 * host plays, paused media that has not ended asks to play again, at most once per retry interval.
 */
export function shouldRetryPassivePlay(
  hostIsPlaying: boolean,
  audio: Pick<HTMLMediaElement, 'paused' | 'ended'> | null | undefined,
  now: number,
  nextAttemptAt: number,
): boolean {
  return hostIsPlaying && !!audio && audio.paused && !audio.ended && now >= nextAttemptAt;
}

/** The config a passive screen shows for a host singer: the host's name, hue and pitch visibility. */
function passiveConfig(rt: PlayerRuntime, p: PassivePlayerState): PlayerRuntime['config'] {
  return {
    ...rt.config,
    name: p.name,
    hue: p.hue,
    hidePitch: p.config?.hidePitch ?? rt.config.hidePitch,
  };
}

const configChanged = (rt: PlayerRuntime, p: PassivePlayerState): boolean => {
  const next = passiveConfig(rt, p);
  return (
    next.name !== rt.config.name ||
    next.hue !== rt.config.hue ||
    next.hidePitch !== rt.config.hidePitch
  );
};

/**
 * The passive screen's singers for the host's list. Null while the ids match (same order) and
 * no displayed name, hue or visibility changed; otherwise a phone joining or leaving keeps the
 * other singers (and their drawn segments), and a renamed singer gets a fresh config.
 */
export function reconcilePassiveRoster(
  current: readonly PlayerRuntime[],
  remote: readonly PassivePlayerState[],
): PlayerRuntime[] | null {
  const currentIds = current.map((p) => p.config.id).join(',');
  const remoteIds = remote.map((p) => p.id).join(',');
  if (currentIds === remoteIds && remote.every((p, i) => !configChanged(current[i], p))) {
    return null;
  }
  const existing = new Map(current.map((rt) => [rt.config.id, rt]));
  return remote.map((p) => {
    const rt = existing.get(p.id);
    if (!rt) {
      return new PlayerRuntime({
        id: p.id,
        name: p.name,
        hue: p.hue,
        isRemote: true,
        hidePitch: p.config?.hidePitch,
        // Lets a phone find its own singer (lane scope)
        deviceId: p.config?.deviceId,
      });
    }
    if (configChanged(rt, p)) rt.config = passiveConfig(rt, p);
    return rt;
  });
}

/**
 * Copies one singer's host state onto its runtime. Returns the host's last hit when it is newer
 * than the runtime's (the caller shows it), otherwise null.
 */
export function applyPassiveSingerState(
  rt: PlayerRuntime,
  pState: PassivePlayerState,
): PassivePlayerState['lastHit'] {
  rt.pitchRef.current = pState.currentPitch;
  rt.activeSegments = pState.activeSegments;
  if (pState.sungSegments) {
    rt.segmentsRef.current = applySungSegments(
      rt.segmentsRef.current,
      pState.sungSegments,
      pState.sungSegmentsDelta,
    );
  }
  rt.trackScores = pState.trackScores;
  rt.score = pState.score;
  rt.combo = pState.combo;

  if (pState.lastHit && (!rt.lastHit || pState.lastHit.timestamp > rt.lastHit.timestamp)) {
    rt.lastHit = pState.lastHit;
    return pState.lastHit;
  }
  return null;
}

/** The runtime of this phone's own singer: by device id, by name only for a runtime without one. */
export function isOwnSinger(
  rt: Pick<PlayerRuntime, 'config'>,
  own: { deviceId?: string; name: string },
): boolean {
  if (rt.config.deviceId) return !!own.deviceId && rt.config.deviceId === own.deviceId;
  return rt.config.name === own.name;
}
