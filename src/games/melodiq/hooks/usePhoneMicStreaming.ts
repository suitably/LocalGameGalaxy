import { useCallback, useEffect, useRef, useState } from 'react';
import { microphoneFailureOf, type MicrophoneFailure } from '../../../modules/audio';
import { MicrophoneManager } from '../audio/MicrophoneManager';
import { startSteadyTicker } from '../../../lib/utils/steadyTicker';
import { createLogger } from '../../../lib/logger';
import { micGainFactor } from '../logic/clientProfile';
import { createPitchBundler, createPitchSequence } from '../logic/pitchFrames';
import { LOCAL_PITCH_EVENT, type LocalPitchDetail } from '../gameplay/logic/windowEvents';

const log = createLogger('PhoneClientEngine');

const SEND_INTERVAL_MS = 33;

interface Options {
  isSessionPlaying: boolean;
  /** The host scores this phone in the running song (`logic/phoneSinging.ts`) and its mic is on. */
  isSinging: boolean;
  micDeviceId?: string;
  /** Input gain in percent (see `ClientProfile.micGain`). */
  micGain?: number;
  sendData: (data: Record<string, unknown>) => void;
}

/**
 * Streams the singer's pitch to the host while a session is playing and this phone sings: a
 * detection about 30 times a second, sent as dated frames (`logic/pitchFrames.ts`, voiced only,
 * about 3 per message); the microphone is released otherwise to save battery. The ticks come from
 * `startSteadyTicker`, so the pitch keeps flowing while the browser is in the background.
 * Returns why the microphone did not open (null while it works or is not needed) and a retry.
 */
export const usePhoneMicStreaming = ({
  isSessionPlaying,
  isSinging,
  micDeviceId,
  micGain,
  sendData,
}: Options) => {
  // Lasts for all songs of this phone, not one per song (see `createPitchSequence`).
  const [nextSeq] = useState(createPitchSequence);
  const [micFailure, setMicFailure] = useState<MicrophoneFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const lastSendRef = useRef(0);
  const micRef = useRef<MicrophoneManager | null>(null);
  const gainRef = useRef(micGainFactor(micGain));

  // Gain changes apply to the running microphone without restarting it.
  useEffect(() => {
    gainRef.current = micGainFactor(micGain);
    micRef.current?.setGain(gainRef.current);
  }, [micGain]);

  useEffect(() => {
    if (!isSessionPlaying || !isSinging) return;

    let mounted = true;
    let mic: MicrophoneManager | null = null;
    let stopTicker: (() => void) | null = null;
    const bundler = createPitchBundler((message) => sendData({ ...message }), nextSeq);

    const tick = (active: MicrophoneManager) => {
      if (!mounted) return;
      const now = performance.now();
      if (now - lastSendRef.current < SEND_INTERVAL_MS - 5) return;
      const pitch = active.getPitch();
      bundler.push(pitch, now);
      window.dispatchEvent(
        new CustomEvent<LocalPitchDetail>(LOCAL_PITCH_EVENT, { detail: { pitch } }),
      );
      lastSendRef.current = now;
    };

    const start = async () => {
      const next = new MicrophoneManager();
      mic = next;
      micRef.current = next;
      try {
        await next.start(micDeviceId, gainRef.current);
        if (!mounted) {
          next.stop();
          return;
        }
        log.debug('Microphone started successfully.');
        stopTicker = startSteadyTicker(SEND_INTERVAL_MS, () => tick(next));
      } catch (err) {
        if (mounted) setMicFailure(microphoneFailureOf(err));
        console.error('[PhoneClientEngine] Failed to start microphone:', err);
      }
    };
    void start();

    return () => {
      mounted = false;
      stopTicker?.();
      if (micRef.current === mic) micRef.current = null;
      mic?.stop();
      setMicFailure(null);
    };
  }, [isSessionPlaying, sendData, micDeviceId, isSinging, nextSeq, attempt]);

  const retryMic = useCallback(() => setAttempt((n) => n + 1), []);
  return { micFailure, retryMic };
};
