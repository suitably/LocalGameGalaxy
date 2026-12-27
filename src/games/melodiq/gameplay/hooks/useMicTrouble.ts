import { useCallback, useSyncExternalStore } from 'react';
import type { MicrophoneFailure } from '../../../../modules/audio';
import { useClientEngine } from '../../phoneClientContext';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';
import type { PlayerRuntime } from './PlayerRuntime';

export interface MicTrouble {
  failure: MicrophoneFailure;
  /** The singers without a working microphone; null on a phone (it is its own). */
  names: string | null;
  retry: () => void;
  /** "Continue without": a phone's mic goes off, so its lane leaves the host and it can rejoin. */
  giveUp?: () => void;
}

/**
 * The microphone that did not open on this screen (#1467, #1468): on the host those of its local
 * singers, on a phone its own. A TV or follower opens none.
 */
export function useMicTrouble(players: PlayerRuntime[], role: SessionRole): MicTrouble | null {
  const { isPassive, isClient } = sessionFlags(role);
  const phone = useClientEngine();

  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = players.map((p) => p.onMicFailureChange(listener));
      return () => stops.forEach((stop) => stop());
    },
    [players],
  );
  // One string for all singers: a new one is a change
  useSyncExternalStore(subscribe, () => players.map((p) => p.micFailure ?? '').join());

  if (isClient) {
    if (!phone.micFailure) return null;
    return {
      failure: phone.micFailure,
      names: null,
      retry: phone.retryMic,
      giveUp: () => phone.setMicOff(true),
    };
  }
  const failed = isPassive ? [] : players.filter((p) => p.micFailure);
  const failure = failed[0]?.micFailure;
  if (!failure) return null;
  return {
    failure,
    names: failed.map((p) => p.config.name).join(', '),
    retry: () => {
      for (const p of failed) {
        p.start().catch((e) => console.warn('[Session] Microphone still does not open:', e));
      }
    },
  };
}
