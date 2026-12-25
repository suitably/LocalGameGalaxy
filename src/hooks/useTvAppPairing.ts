/**
 * Phone side of the pairing [ID: HOOK-TV-APP-PAIRING]
 *
 * Joins the pairing room of `code` (`logic/tvPairing.ts`), sends the screen route once the link
 * is up and calls `onDone` with the outcome: the TV's answer, or `timeout` when no TV answered.
 * Mount it only while a code is being paired: unmounting closes the link.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useWebRTCClient } from '../lib/webrtc';
import {
  PAIRING_TRACKERS,
  pairingRoomId,
  readResultMessage,
  type TvPairOpenMessage,
} from '../lib/tvPairing';

/** Without an answer by then, the code is most likely wrong or the TV app is closed. */
const PAIRING_TIMEOUT_MS = 30_000;

export type TvAppPairingOutcome = 'opened' | 'rejected' | 'timeout';

/** `connecting` until the link to the TV is up, then `sent` until `onDone` reports the answer. */
export function useTvAppPairing(
  code: string,
  route: string,
  onDone: (outcome: TvAppPairingOutcome) => void,
): 'connecting' | 'sent' {
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const onMessage = useCallback((raw: unknown) => {
    const result = readResultMessage(raw);
    if (result) onDoneRef.current(result.opened ? 'opened' : 'rejected');
  }, []);
  const { isConnected, sendData } = useWebRTCClient(pairingRoomId(code), PAIRING_TRACKERS, {
    onMessage,
  });

  // Once per link: one that dropped before the answer may have lost the message.
  const sentRef = useRef(false);
  useEffect(() => {
    if (!isConnected) sentRef.current = false;
    if (!isConnected || sentRef.current) return;
    const message: TvPairOpenMessage = { type: 'tvpair.open', route };
    sentRef.current = sendData(message);
  }, [isConnected, route, sendData]);

  useEffect(() => {
    const timer = setTimeout(() => onDoneRef.current('timeout'), PAIRING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  return isConnected ? 'sent' : 'connecting';
}
