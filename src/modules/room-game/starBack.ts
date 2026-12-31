/**
 * Tells when the two ends of the room's star reach each other again [ID: MOD-ROOM-GAME-STAR-BACK]
 * (ADR-0014)
 *
 * Both ends can lose the other without the other noticing: a guest's link closes and opens again
 * (#2121), or the host page loses its room listener while the guests' links to it stay open (#2162).
 */
import { whileGuestLinked, type FollowStar } from './guestLink';

/** Calls `listener` each time a guest's link opens from now on, not for one that is open already. */
function onGuestLinkOpen(follow: FollowStar, listener: () => void): () => void {
  let following = false;
  const stop = whileGuestLinked(follow, () => {
    if (following) listener();
    return () => undefined;
  });
  following = true;
  return stop;
}

/** Calls `listener` each time the host's connection to its guests is back (`PeerHostLike.onBack`). */
function onHostBack(follow: FollowStar, listener: () => void): () => void {
  let stopWatching: (() => void) | undefined;
  const stopFollowing = follow((star) => {
    stopWatching?.();
    stopWatching = star?.role === 'host' ? star.manager.onBack?.(listener) : undefined;
  });
  return () => {
    stopFollowing();
    stopWatching?.();
  };
}

/** Calls `listener` when this device, guest or host of the star, may have missed something. */
export function onStarBack(follow: FollowStar, listener: () => void): () => void {
  const stopGuest = onGuestLinkOpen(follow, listener);
  const stopHost = onHostBack(follow, listener);
  return () => {
    stopGuest();
    stopHost();
  };
}
