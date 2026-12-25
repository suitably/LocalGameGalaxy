/**
 * Routes phone messages during a session [ID: HOOK-MELODIQ-PEER-MESSAGES]
 *
 * Remote-control commands during a session (`remote.command` room events, host only): profile
 * latency, join mode, part choice (`track.select`), restart and exit, each checked against the
 * sender's role.
 */
import {
  useEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from 'react';
import type { PlayerRuntime } from './PlayerRuntime';
import type { MelodiqParticipant } from '../../types';
import type { WebRTCMicManager } from '../../audio/WebRTCMicManager';
import { joinModeChange, senderMatchesPlayer, trackSelectChange } from '../logic/rosterReconcile';
import { useRoomEvents } from '../../../../modules/room-game/useRoomEvents';
import {
  joinModeOf,
  parseRemoteCommand,
  canSendRemoteCommand,
  profileLatencyOf,
  trackIndexOf,
  type RemoteCommandEvent,
} from '../../logic/remoteCommands';
import { MELODIQ_GAME_KEY, useMelodiqRoomTransport } from '../../hooks/useMelodiqRoomTransport';
import { getRoleForDevice } from '../../logic/clientRoles';
import { createLogger } from '../../../../lib/logger';

const log = createLogger('Session');

interface UsePeerSessionMessagesProps {
  manager: WebRTCMicManager | null;
  playersRef: MutableRefObject<PlayerRuntime[]>;
  setPlayers: Dispatch<SetStateAction<PlayerRuntime[]>>;
  switchTrack: (playerIndex: number, trackIndex: number) => void;
  onExit: () => void;
  audioRef: RefObject<HTMLAudioElement | null>;
  vocalsRef?: RefObject<HTMLAudioElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  activeSessionOverride?: MelodiqParticipant[] | null;
  /** Where a restart begins: the song's `#START`. */
  startSec: number;
}

export function usePeerSessionMessages(props: UsePeerSessionMessagesProps) {
  // Latest props for the listener, which subscribes once per manager.
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  const { manager } = props;
  const room = useMelodiqRoomTransport();
  /** Mutates the phone's player config in place (phone = peer id or device id); re-renders only when it changed. */
  const updatePhonePlayer = (id: string, apply: (p: PlayerRuntime) => boolean) => {
    const { setPlayers, playersRef } = propsRef.current;
    // Applied once, outside the updater: React may run an updater twice (StrictMode), and the
    // second run would find nothing left to change and drop the re-render.
    const player = playersRef.current.find((p) => senderMatchesPlayer(id, p));
    if (!player || !apply(player)) return;
    setPlayers((prev) => {
      const next = [...prev];
      playersRef.current = next;
      return next;
    });
  };

  const handleCommand = (msg: RemoteCommandEvent) => {
    const peerId = msg.from;
    const { audioRef, vocalsRef, videoRef, onExit, activeSessionOverride, startSec } =
      propsRef.current;
    log.debug(`Remote command from ${peerId}:`, msg.command);
    switch (msg.command) {
      case 'UPDATE_PROFILE': {
        const latency = profileLatencyOf(msg);
        if (latency === undefined) break;
        updatePhonePlayer(peerId, (p) => {
          if (p.config.latency === latency) return false;
          p.config.latency = latency;
          return true;
        });
        break;
      }
      case 'restart':
        if (audioRef.current) {
          audioRef.current.currentTime = startSec;
          if (vocalsRef?.current) vocalsRef.current.currentTime = startSec;
          if (videoRef.current) videoRef.current.currentTime = startSec;
        }
        break;
      // 'next' is handled once by the host's playback (useHostPlaybackCommands: score, then the
      // next queued song); seeking to the end here as well raced with that.
      case 'exit':
        onExit();
        break;
      case 'track.select': {
        const trackIndex = trackIndexOf(msg);
        if (trackIndex === undefined) break;
        // A spectator's part mic also means "I sing now" (watch-only ends); a phone off the host list is added
        // there first (useHostPhoneJoin) and becomes visible through the override sync.
        const { activeSessionOverride: list, playersRef, switchTrack } = propsRef.current;
        updatePhonePlayer(peerId, (p) => {
          const change = trackSelectChange(p.config, list, peerId);
          if (!change) return false;
          Object.assign(p.config, change);
          return true;
        });
        const idx = playersRef.current.findIndex((p) => senderMatchesPlayer(peerId, p));
        if (idx !== -1) switchTrack(idx, trackIndex);
        break;
      }
      case 'session.join_mode': {
        const isSpectator = joinModeOf(msg) === 'spectator';
        updatePhonePlayer(peerId, (p) => {
          const change = joinModeChange(p.config, activeSessionOverride, peerId, isSpectator);
          if (!change) return false;
          log.debug(`Phone ${peerId} hidePitch set to ${change.hidePitch}`);
          Object.assign(p.config, change);
          return true;
        });
        break;
      }
    }
  };

  // Phones only publish to the host; `manager` is null on a phone, so this never runs there.
  useRoomEvents<RemoteCommandEvent>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: !!manager && !!room,
    onEvent: (event) => {
      const cmd = parseRemoteCommand(event);
      if (!cmd || cmd.to !== undefined || cmd.from === room?.selfId) return;
      if (canSendRemoteCommand(getRoleForDevice(cmd.from), cmd.command)) handleCommand(cmd);
    },
  });
}
