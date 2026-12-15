/**
 * The host's game state publisher [ID: HOOK-MELODIQ-HOST-STATE-STREAM]
 *
 * The only place that sends the host game state. Each playback report of the scoring loop is
 * assembled by `buildHostState` (`logic/hostStateStream.ts`) and throttled to the TV
 * (`GAME_STATE` through `sendTvState`, ~30/s) and to the phones (`game_state_update`, ~20/s,
 * serialized once for all phones; network screens are skipped, they get the TV stream). When
 * the song is deselected or the player unmounts, the stop state goes out, never throttled away.
 */
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { isScreenPeer } from '../../../lib/webrtc/logic/screenPeer';
import { useWebRTC } from '../audio/webRTCContextCore';
import { type Song } from '../db';
import { useYouTubeConsent } from '../gameplay/hooks/useYouTubeConsentGate';
import {
  buildHostState,
  createStateStream,
  type HostGameState,
  type HostSessionFlags,
  type HostStateUpdate,
  hostStopState,
  materializeHostState,
  PHONE_STATE_INTERVAL_MS,
  TV_STATE_INTERVAL_MS,
} from '../logic/hostStateStream';

interface HostStateStreamOptions {
  selectedSong: Song | null;
  /** Delivers a state to the TV unchanged (`useTVMode().sendGameUpdate`). */
  sendTvState?: (state: HostGameState) => void;
  /** The session whose results screens the TV and the phones show too (ignored on a client). */
  sessionRef: RefObject<HostSessionFlags | null>;
  /** Client mode: no results flags and no phone broadcast. */
  isClient: boolean;
}

/** Returns a stable `publish(report)` for the scoring loop's playback reports. */
export function useHostStateStream({
  selectedSong,
  sendTvState,
  sessionRef,
  isClient,
}: HostStateStreamOptions) {
  const { manager } = useWebRTC();
  const youTubeConsent = useYouTubeConsent();
  const tvStream = useRef(createStateStream(TV_STATE_INTERVAL_MS));
  const phoneStream = useRef(createStateStream(PHONE_STATE_INTERVAL_MS));
  const deps = useRef({ selectedSong, sendTvState, sessionRef, isClient, manager, youTubeConsent });
  useEffect(() => {
    deps.current = { selectedSong, sendTvState, sessionRef, isClient, manager, youTubeConsent };
  });

  const send = useCallback((update: HostStateUpdate, force: boolean) => {
    const { sendTvState: toTv, manager: room, isClient: client } = deps.current;
    const now = Date.now();
    let built: HostGameState | null = null;
    const build = () => (built ??= materializeHostState(update));

    const tv = tvStream.current.next(update.isPlaying, now, build, force);
    if (tv && toTv) toTv(tv);

    if (room && !client) {
      const phones = phoneStream.current.next(update.isPlaying, now, build, force);
      if (phones) {
        room.broadcast(
          { type: 'game_state_update', state: { ...phones, hostTimestamp: now } },
          (peer) => !isScreenPeer(peer),
        );
      }
    }
  }, []);

  const publish = useCallback(
    (report: HostStateUpdate) => {
      const { selectedSong: song, sessionRef: session, isClient: client } = deps.current;
      if (!song) return;
      const flags = client ? undefined : session.current;
      send(buildHostState(report, song, flags, deps.current.youTubeConsent), false);
    },
    [send],
  );

  // The stop state when no song is selected, and when the song changes or the player unmounts
  useEffect(() => {
    if (!selectedSong) {
      send(hostStopState(), true);
      return;
    }
    return () => send(hostStopState(), true);
  }, [selectedSong, send]);

  return publish;
}
