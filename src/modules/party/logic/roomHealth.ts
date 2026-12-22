/**
 * When a party device should tell its player that something is stuck [ID: LOGIC-PARTY-ROOM-HEALTH]
 *
 * Pure thresholds behind `PartyRoomConnecting` and `PartyRoomNotices`: a game page that waits
 * for the host too long, a host whose presence pings (every 3 s) stopped, and no broker at all.
 */

/** A game page still waiting for the host's first state after this long offers a way out. */
export const CONNECTING_TOO_LONG_MS = 10_000;
/** No presence ping from the host for this long: guests wait for it to reconnect. */
export const HOST_AWAY_AFTER_MS = 10_000;
/** A new host waits this long for the running game before it offers to start again. */
export const GAME_WAIT_MS = 5_000;
/** No broker connected for this long: the connection service cannot be reached. */
export const BROKER_DOWN_AFTER_MS = 8_000;

/** True when `since` (ms, `null`: not waiting) lies more than `limitMs` before `now`. */
export function waitedTooLong(since: number | null, now: number, limitMs: number): boolean {
  return since !== null && now - since > limitMs;
}
