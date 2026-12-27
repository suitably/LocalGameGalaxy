import React from 'react';
import type { MicrophoneManager } from '../audio/MicrophoneManager';
import {
  detectBeep,
  LatencyCalibratorPanel,
  REMOTE_BEEP_LEAD_MS,
} from '../../../modules/audio/latency';

interface RemoteLatencyCalibratorProps {
  onComplete: (latencyMs: number) => void;
  deviceId: string;
  sendClientCommand: (command: string, data?: Record<string, unknown>) => void;
}

/**
 * Phone side: the host plays the beep a fixed lead after the command was sent, so what this phone's
 * mic measures beyond it is the delay a singer has, without the command's way to the host (#1503).
 */
export const RemoteLatencyCalibrator: React.FC<RemoteLatencyCalibratorProps> = ({
  onComplete,
  deviceId,
  sendClientCommand,
}) => {
  const measureOneSample = (mic: MicrophoneManager, threshold: number) => {
    const sample = detectBeep(mic, threshold, {
      startDelayMs: 10,
      minElapsedMs: REMOTE_BEEP_LEAD_MS,
      latencyOffsetMs: REMOTE_BEEP_LEAD_MS,
      timeoutMs: REMOTE_BEEP_LEAD_MS + 1000,
    });
    sendClientCommand('CALIBRATE_PLAY_BEEP');
    return sample;
  };

  return (
    <LatencyCalibratorPanel
      deviceId={deviceId}
      onComplete={onComplete}
      measureOneSample={measureOneSample}
    />
  );
};
