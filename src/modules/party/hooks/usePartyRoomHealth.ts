/**
 * Whether the broker and the host of a party room can still be heard [ID: HOOK-PARTY-ROOM-HEALTH]
 *
 * Checked every 2 s: no broker connected (`partyMailbox`) for `BROKER_DOWN_AFTER_MS` while the
 * room is not on the QR-signaled star, and — on a
 * guest — no presence ping from the host (of the room, or `hostId`: the device running the game)
 * for `HOST_AWAY_AFTER_MS`. `retry` reconnects the party
 * and room mailboxes at once instead of at their next automatic attempt.
 */
import { useCallback, useEffect, useState } from 'react';
import { isRoomStarConnected, isRoomStarRefusing, roomMailbox } from '../../room-game';
import { partyMailbox } from '../logic/partyMailbox';
import { lostPartyQrLink } from '../logic/partyQrLinks';
import { universalPartyManager } from '../logic/universalPartyManager';
import { BROKER_DOWN_AFTER_MS, HOST_AWAY_AFTER_MS, waitedTooLong } from '../logic/roomHealth';

const CHECK_EVERY_MS = 2000;

export function usePartyRoomHealth(roomId: string | null, hostId?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);

  const unreachable = waitedTooLong(partyMailbox.disconnectedSince, now, BROKER_DOWN_AFTER_MS);

  const retry = useCallback(() => {
    partyMailbox.reconnect();
    roomMailbox.reconnect();
  }, []);

  return {
    now,
    /** A message over the direct link was too large and did not arrive. */
    tooLarge: roomId !== null && isRoomStarRefusing(roomId),
    // A room on the QR-signaled star needs no broker (ADR-0014).
    brokerDown: !(roomId !== null && isRoomStarConnected(roomId)) && unreachable,
    /** No broker answers, whether or not a star does without one: new guests cannot come over it. */
    unreachable,
    /** This device reaches nobody right now (no broker, not on the star), however briefly. */
    offline:
      !(roomId !== null && isRoomStarConnected(roomId)) && partyMailbox.disconnectedSince !== null,
    /** This guest was connected directly to the host (QR) and is not any more. */
    directLost: roomId !== null && lostPartyQrLink(roomId),
    hostAway:
      roomId !== null &&
      waitedTooLong(universalPartyManager.hostHeardAt(roomId, hostId), now, HOST_AWAY_AFTER_MS),
    retry,
  };
}
