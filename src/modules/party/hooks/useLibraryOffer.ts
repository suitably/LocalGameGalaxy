/**
 * Library offers of a party room for the screen [ID: MOD-PARTY-LIBRARY-OFFER-HOOK]
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { libraryShareApi, type ShareStatus } from '../../../lib/companion/libraryShareApi';
import { isSealingSupported } from '../../room-game/sealed';
import { receivedState, sentState } from '../logic/libraryOffer';
import { followedOffers, followLibraryOffers } from '../logic/libraryOfferRoom';
import { partyDeviceKeys } from '../logic/partyDeviceKeys';
import { hasPairedServer } from '../logic/playedTonightAcquire';

const CLOCK_MS = 1000;

/** The current time while `running`, so that an offer is seen to run out. */
function useClock(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

export function useLibraryOffer(roomId: string) {
  const subscribe = useCallback(
    (listener: () => void) => followLibraryOffers(roomId).subscribe(listener),
    [roomId],
  );
  const { sent, received } = useSyncExternalStore(subscribe, () => followedOffers(roomId));
  const now = useClock(sent !== null || received !== null);

  return {
    sent: sent && { ...sent, state: sentState(sent, now) },
    received: received && { ...received, state: receivedState(received, now) },
    offer: (guestId: string, endJoined?: boolean) =>
      followLibraryOffers(roomId).offer(guestId, endJoined),
    withdraw: () => followLibraryOffers(roomId).withdraw(),
    look: () => followLibraryOffers(roomId).look(),
    dismiss: () => followLibraryOffers(roomId).dismiss(),
    /** Whether address and code can be sealed for this player's device. */
    canSealFor: (id: string) =>
      isSealingSupported() &&
      partyDeviceKeys.keyOf(roomId, id) !== undefined &&
      partyDeviceKeys.rivalOf(roomId, id) === undefined,
  };
}

/**
 * The share of this device's own server, as the host sees it; null without a server that can share
 * or without the right to manage it. `reload` after an action.
 */
export function useOwnShare(enabled: boolean): {
  share: ShareStatus | null;
  reload: () => Promise<void>;
} {
  const [share, setShare] = useState<ShareStatus | null>(null);
  const reload = useCallback(
    () =>
      enabled && hasPairedServer()
        ? libraryShareApi.shareStatus().then(setShare, () => setShare(null))
        : Promise.resolve(),
    [enabled],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return { share: enabled ? share : null, reload };
}
