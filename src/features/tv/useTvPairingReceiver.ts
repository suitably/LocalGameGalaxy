/**
 * TV side of the pairing [ID: HOOK-TV-PAIRING-RECEIVER]
 *
 * Waits in the pairing room of a fresh code (`logic/tvPairing.ts`) as a WebRTC host and calls
 * `onRoute` with the first screen route a phone sends. `renew` draws a new code (and room).
 * `unreachable` is true while the device is offline or no pairing tracker answers.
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
/** No tracker answer within this time: the code cannot be reached. */
export const ANNOUNCE_TIMEOUT_MS = 10_000;

export function useTvPairingReceiver(onRoute: (route: string) => void) {
  const [code, setCode] = useState(() => generatePairingCode());
  const onRouteRef = useRef(onRoute);
  useEffect(() => {
    onRouteRef.current = onRoute;
  }, [onRoute]);

  const [online, setOnline] = useState(() => navigator.onLine);
  /** Counts the returns of the network; each one announces the code afresh. */
  const [attempt, setAttempt] = useState(0);
  const [announce, setAnnounce] = useState<{ key: string; reached: boolean } | null>(null);
  const key = `${code}:${attempt}`;

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      setAttempt((count) => count + 1);
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const failed = () =>
      setAnnounce((last) => (last?.key === key && last.reached ? last : { key, reached: false }));
    const deadline = setTimeout(failed, ANNOUNCE_TIMEOUT_MS);
    const manager = new WebRTCHostManager(pairingRoomId(code), PAIRING_TRACKERS, {
      onAnnounced: () => setAnnounce({ key, reached: true }),
      onMessage: (peerId, message) => {
        const result = timer ? null : answerOpenMessage(message);
        if (!result) return;
        manager.sendToPeer(peerId, result.answer);
        const { route } = result;
        if (route) timer = setTimeout(() => onRouteRef.current(route), OPEN_DELAY_MS);
      },
    });
    manager.start().catch(failed);
    return () => {
      clearTimeout(deadline);
      clearTimeout(timer);
      manager.stop();
    };
  }, [code, key]);

  const renew = useCallback(() => setCode(generatePairingCode()), []);
  const unreachable = !online || (announce?.key === key && !announce.reached);
  return { code, renew, unreachable };
}
