/**
 * Which connection a phone uses to reach the host [ID: LOGIC-MELODIQ-PHONE-PATH] (#1143)
 *
 * The party room's star comes first; the tracker is the fallback for a phone without a star, or
 * whose star does not reach a Melodiq host within `STAR_GRACE_MS`.
 */

/** Time the star gets to reach the host before the tracker is tried as well. */
export const STAR_GRACE_MS = 4000;

export interface PhonePath {
  /** The host answered over the star. */
  starConnected: boolean;
  /** The tracker connection is switched on. */
  trackerWanted: boolean;
}

export type PhonePathEvent = 'star-connected' | 'star-lost' | 'grace-over';

/** `expectsStar`: the star is there or about to connect, so the tracker waits. */
export const initialPhonePath = (expectsStar: boolean): PhonePath => ({
  starConnected: false,
  trackerWanted: !expectsStar,
});

export function phonePathReducer(path: PhonePath, event: PhonePathEvent): PhonePath {
  switch (event) {
    case 'star-connected':
      return { starConnected: true, trackerWanted: false };
    case 'star-lost':
      return path.starConnected ? { ...path, starConnected: false } : path;
    case 'grace-over':
      return path.starConnected ? path : { ...path, trackerWanted: true };
  }
}

/** True while the phone waits for the star; after `STAR_GRACE_MS` of it, `grace-over` is due. */
export const isInStarGrace = (path: PhonePath): boolean =>
  !path.starConnected && !path.trackerWanted;

/**
 * Whether the phone counts as connected. Both at once is the moment the star takes over and the
 * tracker connection is being closed: to the host the phone is then a new one, so callers see a
 * short gap and, on the reconnect, send again whatever they send on connect.
 */
export const isPhoneConnected = (path: PhonePath, trackerConnected: boolean): boolean =>
  path.starConnected !== trackerConnected;
