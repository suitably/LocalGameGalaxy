import { useCallback, useEffect, useRef, useState } from 'react';
import { MicrophoneManager } from '../../../modules/audio';
import { initialMicOnsetState, nextMicFrame, type MicOnsetResult } from '../logic/micOnset';

const PITCH_POLL_INTERVAL_MS = 80;

/** What one microphone poll heard: the pitch (fractional MIDI) and a note that started now. */
export type MicHeard = Omit<MicOnsetResult, 'state'>;

/**
 * Microphone on/off. Every poll calls `onHeard` with the fractional pitch and, when a note
 * started (energy onset, see `logic/micOnset.ts`), its onset, so repeated notes register too.
 * `onFailed` gets the error of a microphone that did not start, unless it was turned off meanwhile.
 */
export const useMicPitch = (
  onHeard: (heard: MicHeard) => void,
  onFailed: (error: unknown) => void,
) => {
  const [isMicActive, setIsMicActive] = useState<boolean>(false);
  const micManagerRef = useRef<MicrophoneManager | null>(null);
  const onHeardRef = useRef(onHeard);
  const onFailedRef = useRef(onFailed);
  useEffect(() => {
    onHeardRef.current = onHeard;
    onFailedRef.current = onFailed;
  }, [onHeard, onFailed]);

  const turnOff = useCallback(() => {
    const mic = micManagerRef.current;
    if (!mic) return;
    micManagerRef.current = null;
    void mic.stop();
    setIsMicActive(false);
    onHeardRef.current({ pitch: null, onset: null });
  }, []);

  const turnOn = useCallback(async () => {
    if (micManagerRef.current) return;
    const mic = new MicrophoneManager();
    // Known before the device answers, so turning off or leaving can stop a pending start
    micManagerRef.current = mic;
    try {
      await mic.start();
      if (micManagerRef.current === mic) setIsMicActive(true);
    } catch (err) {
      console.error('[MelodiqNotes] Error accessing microphone:', err);
      void mic.stop();
      if (micManagerRef.current !== mic) return;
      micManagerRef.current = null;
      onFailedRef.current(err);
    }
  }, []);

  /** Safe in any state: the last call wins, also while the microphone is still starting. */
  const setMicrophone = useCallback(
    (on: boolean) => {
      if (on) void turnOn();
      else turnOff();
    },
    [turnOn, turnOff],
  );

  useEffect(() => {
    if (!isMicActive) return;
    let state = initialMicOnsetState();
    const interval = setInterval(() => {
      const mic = micManagerRef.current;
      if (!mic) return;
      const rms = mic.getCurrentVolume();
      const res = mic.getPitch();
      const next = nextMicFrame(state, { rms, pitch: res && res.note > 0 ? res.note : null });
      state = next.state;
      onHeardRef.current({ pitch: next.pitch, onset: next.onset });
    }, PITCH_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isMicActive]);

  useEffect(
    () => () => {
      void micManagerRef.current?.stop();
      micManagerRef.current = null;
    },
    [],
  );

  return { isMicActive, setMicrophone };
};
