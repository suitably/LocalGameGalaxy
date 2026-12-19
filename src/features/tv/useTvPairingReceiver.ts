/**
 * TV side of the pairing [ID: HOOK-TV-PAIRING-RECEIVER]
 *
 * Waits in the pairing room of a fresh code (`logic/tvPairing.ts`) as a WebRTC host and calls
 * `onRoute` with the first screen route a phone sends. `renew` draws a new code (and room).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { WebRTCHostManager } from '../../lib/webrtc';
import {
  answerOpenMessage,
  generatePairingCode,
  PAIRING_TRACKERS,
  pairingRoomId,
} from '../../lib/tvPairing';

/** Time for the answer to leave the data channel before the page (and the link) goes away. */
const OPEN_DELAY_MS = 400;

export function useTvPairingReceiver(onRoute: (route: string) => void) {
  const [code, setCode] = useState(() => generatePairingCode());
  const onRouteRef = useRef(onRoute);
  useEffect(() => {
    onRouteRef.current = onRoute;
  }, [onRoute]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const manager = new WebRTCHostManager(pairingRoomId(code), PAIRING_TRACKERS, {
      onMessage: (peerId, message) => {
        const result = timer ? null : answerOpenMessage(message);
        if (!result) return;
        manager.sendToPeer(peerId, result.answer);
        const { route } = result;
        if (route) timer = setTimeout(() => onRouteRef.current(route), OPEN_DELAY_MS);
      },
    });
    void manager.start();
    return () => {
      clearTimeout(timer);
      manager.stop();
    };
  }, [code]);

  const renew = useCallback(() => setCode(generatePairingCode()), []);
  return { code, renew };
}
