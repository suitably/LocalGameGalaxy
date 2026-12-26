/**
 * Follows a guest's link to the host of the room's star [ID: MOD-ROOM-GAME-GUEST-LINK] (ADR-0014)
 *
 * The star of a room comes, goes and changes (reload, scanned again, host handover), and the link
 * of one star can close and open again. `follow` names the stars (`followRoomStar`).
 */
import type { PeerClientLike } from './peerTransport';
import type { RoomStar } from './roomStar';

type FollowStar = (follower: (star: RoomStar | null) => void) => () => void;

/** Calls `serve` whenever the link is open, and the function it returned when that link is gone. */
export function whileGuestLinked(
  follow: FollowStar,
  serve: (link: PeerClientLike) => () => void,
): () => void {
  let stopServing: (() => void) | undefined;
  let stopWatching: (() => void) | undefined;
  const end = () => {
    stopServing?.();
    stopServing = undefined;
  };
  const stopFollowing = follow((star) => {
    stopWatching?.();
    stopWatching = undefined;
    end();
    if (star?.role !== 'guest') return;
    const update = () => {
      if (!star.isOpen()) end();
      else stopServing ??= serve(star.link);
    };
    stopWatching = star.onOpenChange?.(update);
    update();
  });
  return () => {
    stopFollowing();
    stopWatching?.();
    end();
  };
}

/** Calls `listener` each time the link opens from now on, not for one that is open already. */
export function onGuestLinkOpen(follow: FollowStar, listener: () => void): () => void {
  let following = false;
  const stop = whileGuestLinked(follow, () => {
    if (following) listener();
    return () => undefined;
  });
  following = true;
  return stop;
}
