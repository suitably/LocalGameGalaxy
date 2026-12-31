/**
 * Phone: the connection to the host [ID: HOOK-MELODIQ-PHONE-CONNECTION] (ADR-0014)
 *
 * In a party room with a direct connection to the host (the star) everything, microphone pitch
 * included, goes over it and no tracker is contacted. The tracker connection (`useWebRTCClient`)
 * is the fallback: for a phone without a star, and when the star does not reach a Melodiq host
 * within `STAR_GRACE_MS`. A star that connects later takes over again.
 */
import { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  connectLinkedHost,
  followMovedHost,
  linkProof,
  partyCertificate,
  runMessageHandler,
  useWebRTCClient,
  type LinkedHost,
} from '../../../lib/webrtc';
import { expectsPartyStar } from '../../../modules/party';
import { followStarGuestLines } from '../../../modules/room-game';
import {
  initialPhonePath,
  isInStarGrace,
  phoneLinkStatus,
  phonePathReducer,
  STAR_GRACE_MS,
} from '../logic/phonePath';
import type { MelodiqNetworkMessage } from '../types';
import { MELODIQ_GAME_KEY } from './useMelodiqRoomTransport';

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
    const run = (handler: () => void) => runMessageHandler('MelodiqPhone', message.type, handler);
    run(() => optionsRef.current.onMessage(message));
    for (const listener of [...listenersRef.current]) run(() => listener(message));
  }, []);

  const starRef = useRef<LinkedHost | null>(null);
  const [path, dispatch] = useReducer(phonePathReducer, partyId, (room) =>
    initialPhonePath(room !== null && expectsPartyStar(room)),
  );

  useEffect(() => {
    if (!partyId) return;
    let stopFollowing: (() => void) | undefined;
    let left = false;
    // The host has to hear of the certificate now, to know this phone if it falls back later
    void partyCertificate(partyId).then((own) => {
      if (left) return;
      const proof = linkProof(partyId, own?.fingerprint);
      stopFollowing = followStarGuestLines(partyId, MELODIQ_GAME_KEY, (lines) => {
        const host = connectLinkedHost(lines, {
          partyId,
          getIdentity: () => ({ ...optionsRef.current.getIdentity(), ...proof }),
          onConnected: () => dispatch('star-connected'),
          onLost: () => dispatch('star-lost'),
          onAppMessage: (message) => deliver(message as MelodiqNetworkMessage),
        });
        starRef.current = host;
        return () => {
          host.stop();
          starRef.current = null;
          dispatch('star-lost');
        };
      });
    });
    return () => {
      left = true;
      stopFollowing?.();
    };
  }, [partyId, deliver]);

  const inGrace = isInStarGrace(path);
  useEffect(() => {
    if (!inGrace) return;
    const timer = setTimeout(() => dispatch('grace-over'), STAR_GRACE_MS);
    return () => clearTimeout(timer);
  }, [inGrace]);

  const tracker = useWebRTCClient<MelodiqNetworkMessage>(partyId, trackerUrls, {
    autoConnect: path.trackerWanted,
    onMessage: deliver,
    getIdentity,
    getCertificate: partyCertificate,
    onHostMoved: (code) => followMovedHost(partyId, code),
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

  const status = phoneLinkStatus(path, tracker.status);
  return {
    isConnected: status === 'connected',
    status,
    sendData,
    addMessageListener,
    resendIdentity,
  };
}
