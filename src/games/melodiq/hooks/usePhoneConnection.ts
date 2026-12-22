/**
 * Phone: the connection to the host [ID: HOOK-MELODIQ-PHONE-CONNECTION] (ADR-0014)
 *
 * In a party room with a direct connection to the host (the star) everything, microphone pitch
 * included, goes over it and no tracker is contacted. The tracker connection (`useWebRTCClient`)
 * is the fallback: for a phone without a star, and when the star does not reach a Melodiq host
 * within `STAR_GRACE_MS`. A star that connects later takes over again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { connectLinkedHost, useWebRTCClient, type LinkedHost } from '../../../lib/webrtc';
import { expectsPartyStar } from '../../../modules/party';
import { followStarGuestLines } from '../../../modules/room-game';
import type { MelodiqNetworkMessage } from '../types';
import { MELODIQ_GAME_KEY } from './useMelodiqRoomTransport';

/** Time the star gets to reach the host before the tracker is tried as well. */
const STAR_GRACE_MS = 4000;

interface Options {
  onMessage: (message: MelodiqNetworkMessage) => void;
  getIdentity: () => { name: string; hue: number; deviceId?: string };
}

export function usePhoneConnection(
  partyId: string | null,
  trackerUrls: string[],
  { onMessage, getIdentity }: Options,
) {
  const optionsRef = useRef({ onMessage, getIdentity });
  useEffect(() => {
    optionsRef.current = { onMessage, getIdentity };
  }, [onMessage, getIdentity]);
  /** Extra listeners next to `onMessage` (the room transport). */
  const listenersRef = useRef(new Set<(message: MelodiqNetworkMessage) => void>());
  const deliver = useCallback((message: MelodiqNetworkMessage) => {
    optionsRef.current.onMessage(message);
    for (const listener of [...listenersRef.current]) listener(message);
  }, []);

  const starRef = useRef<LinkedHost | null>(null);
  const [starConnected, setStarConnected] = useState(false);
  const [trackerWanted, setTrackerWanted] = useState(() => !partyId || !expectsPartyStar(partyId));

  useEffect(() => {
    if (!partyId) return;
    return followStarGuestLines(partyId, MELODIQ_GAME_KEY, (lines) => {
      const host = connectLinkedHost(lines, {
        partyId,
        getIdentity: () => optionsRef.current.getIdentity(),
        onConnected: () => {
          setStarConnected(true);
          setTrackerWanted(false);
        },
        onLost: () => setStarConnected(false),
        onAppMessage: (message) => deliver(message as MelodiqNetworkMessage),
      });
      starRef.current = host;
      return () => {
        host.stop();
        starRef.current = null;
        setStarConnected(false);
      };
    });
  }, [partyId, deliver]);

  useEffect(() => {
    if (starConnected || trackerWanted) return;
    const timer = setTimeout(() => setTrackerWanted(true), STAR_GRACE_MS);
    return () => clearTimeout(timer);
  }, [starConnected, trackerWanted]);

  const tracker = useWebRTCClient<MelodiqNetworkMessage>(partyId, trackerUrls, {
    autoConnect: trackerWanted,
    onMessage: deliver,
    getIdentity,
  });
  const { sendData: sendOverTracker, resendIdentity: resendOverTracker } = tracker;

  const sendData = useCallback(
    (data: unknown): boolean => (starRef.current?.send(data) ? true : sendOverTracker(data)),
    [sendOverTracker],
  );
  const resendIdentity = useCallback(() => {
    starRef.current?.resendIdentity();
    resendOverTracker();
  }, [resendOverTracker]);
  const addMessageListener = useCallback((listener: (message: MelodiqNetworkMessage) => void) => {
    const listeners = listenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    // Both at once: the star has just taken over and the tracker connection is being closed. To
    // the host this phone is then a new one, so callers see a short gap and, on the reconnect,
    // send again whatever they send on connect.
    isConnected: starConnected !== tracker.isConnected,
    statusMessage: tracker.statusMessage,
    sendData,
    addMessageListener,
    resendIdentity,
  };
}
