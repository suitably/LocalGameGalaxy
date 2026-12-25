import { useEffect, useRef, type RefObject } from 'react';
import { useRoomEvents } from '../../../modules/room-game/useRoomEvents';
import { playCalibrationBeep } from '../../../modules/audio/latency';
import { type WebRTCMicManager } from '../audio/WebRTCMicManager';
import { type MelodiqSessionHandle } from '../gameplay/MelodiqSession';
import { hostPlaybackActionFor } from '../logic/hostPlaybackCommand';
import {
  handleRemoteCommandEvent,
  type RemoteCommandEvent,
  type RemoteCommandName,
} from '../logic/remoteCommands';
import { callHostCommand, registerHostCommand } from '../logic/playbackActions';
import { getRoleForDevice } from '../logic/clientRoles';
import { MELODIQ_GAME_KEY, useMelodiqRoomTransport } from './useMelodiqRoomTransport';

interface Options {
  /** False on a phone (no host manager): the host handler must not run there. */
  enabled: boolean;
  manager: WebRTCMicManager | null;
}

/** Runs a phone command on the host (`useHostPlaybackCommands`). */
const forward = (command: RemoteCommandName, value: unknown) => callHostCommand({ command, value });

/**
 * Host side of the phone remote: `remote.command` room events run on the host
 * (`callHostCommand`), also with a TV connected — the host runs the real session and the
 * queue, the TV window only renders it and ignores playback commands.
 */
export function useHostRemoteCommands({ enabled, manager }: Options): void {
  const room = useMelodiqRoomTransport();

  useRoomEvents<RemoteCommandEvent>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: enabled && !!room,
    onEvent: (event) =>
      handleRemoteCommandEvent(event, {
        forward,
        playCalibrationBeep: (deviceId) =>
          void playCalibrationBeep(manager?.getDeviceRttMs(deviceId) ?? null),
        selfId: room?.selfId ?? '',
        getRole: getRoleForDevice,
      }),
  });
}

/**
 * Handles host commands (`callHostCommand`: phone remote commands) on the host device. `play` and
 * `pause` set that state, only `toggle` flips it (`hostPlaybackActionFor`, #1025).
 */
export function useHostPlaybackCommands(
  isClient: boolean,
  hasSelectedSong: boolean,
  queueLength: number,
  sessionRef: RefObject<MelodiqSessionHandle | null>,
  playNext: () => void,
) {
  // The latest values: `playNext` closes over the queue and the selected song of this render, so a
  // listener bound once must not call an old copy (it would pop a stale queue).
  const latest = useRef({ hasSelectedSong, queueLength, playNext });
  useEffect(() => {
    latest.current = { hasSelectedSong, queueLength, playNext };
  });

  useEffect(() => {
    if (isClient) return; // Clients don't handle host commands locally

    return registerHostCommand(({ command }) => {
      const current = latest.current;
      const session = sessionRef.current;
      const action = hostPlaybackActionFor(command, {
        hasSelectedSong: current.hasSelectedSong,
        isPlaying: Boolean(session?.isPlaying),
        queueLength: current.queueLength,
      });
      if (action === 'toggle') session?.togglePlay();
      else if (action === 'play_next') current.playNext();
    });
  }, [isClient, sessionRef]);
}
