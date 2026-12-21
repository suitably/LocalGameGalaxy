/**
 * Direct (QR-signaled) connection of a party room for the lobby screen [ID: HOOK-PARTY-QR-JOIN]
 *
 * Host: `usePartyQrHost` gives the offer for the invite QR and takes scanned answer codes.
 * Guest: `usePartyQrGuest` answers the offer of the invite link it was opened with and gives the
 * code to show to the host. A guest with an open link can add further players for the host
 * (`usePartyQrRelay`). The connections themselves live in `partyQrLinks.ts` (ADR-0014).
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { parseGameUrlParams } from '../../sharing';
import {
  currentPartyQrGuest,
  currentPartyQrHost,
  openPartyQrHost,
  startPartyQrGuest,
  subscribePartyQrLinks,
  type PartyQrGuestSnapshot,
  type PartyQrHostSnapshot,
  type ScanResult,
} from '../logic/partyQrLinks';
import { readOffer, withoutOffer, type QrHandshake } from '../logic/qrJoin';
import { universalPartyManager } from '../logic/universalPartyManager';

const NO_HOST: PartyQrHostSnapshot = { offer: null, guests: 0 };
const noSubscription = () => () => undefined;

/** True where a direct connection can exist at all (WebRTC in this browser). */
const canLinkDirectly = (): boolean => typeof RTCPeerConnection !== 'undefined';

/**
 * Host side. Starts when `active` first turns true (the host shows its QR code) and then stays
 * for the room, so a hidden QR code does not drop the connected guests.
 */
export function usePartyQrHost(roomId: string, active: boolean) {
  const host = useSyncExternalStore(subscribePartyQrLinks, () => currentPartyQrHost(roomId));
  useEffect(() => {
    if (active && canLinkDirectly()) {
      openPartyQrHost(roomId, universalPartyManager.getMyPlayerId());
    }
  }, [active, roomId]);

  const snapshot = useSyncExternalStore(
    host?.subscribe ?? noSubscription,
    host?.getSnapshot ?? (() => NO_HOST),
  );
  const acceptScan = useCallback(
    (text: string): Promise<ScanResult> =>
      host ? host.acceptScan(text) : Promise.resolve('refused'),
    [host],
  );
  return { started: host !== null, ...snapshot, acceptScan };
}

/** The offer of the link this page was opened with; it is removed from the address bar. */
function takeOfferFromUrl() {
  const offer = readOffer(parseGameUrlParams());
  if (offer) {
    const { pathname, search, hash } = window.location;
    window.history.replaceState(window.history.state, '', pathname + search + withoutOffer(hash));
  }
  return offer;
}

/** Guest side; null when this device has no direct connection attempt for the room. */
export function usePartyQrGuest(roomId: string, isHost: boolean): PartyQrGuestSnapshot | null {
  const guest = useSyncExternalStore(subscribePartyQrLinks, () => currentPartyQrGuest(roomId));
  useEffect(() => {
    if (isHost || !canLinkDirectly()) return;
    const offer = takeOfferFromUrl();
    if (offer) startPartyQrGuest(roomId, universalPartyManager.getMyPlayerId(), offer);
  }, [roomId, isHost]);

  return useSyncExternalStore(
    guest?.subscribe ?? noSubscription,
    guest?.getSnapshot ?? (() => null),
  );
}

const currentHostId = (): string | null => universalPartyManager.getRoomState()?.hostId ?? null;

/**
 * A directly connected guest adds a player for the host (host without a camera, or out of
 * reach): while `active`, it holds a fresh offer of the host and passes scanned answer codes on.
 */
export function usePartyQrRelay(roomId: string, active: boolean) {
  const guest = useSyncExternalStore(subscribePartyQrLinks, () => currentPartyQrGuest(roomId));
  const link = useSyncExternalStore(
    guest?.subscribe ?? noSubscription,
    guest?.getSnapshot ?? (() => null),
  );
  const started = active && guest !== null && link?.state === 'open';
  const [offer, setOffer] = useState<QrHandshake | null>(null);
  /** Raised after each scan: the shown offer is used up then. */
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!started || !guest) return;
    let current = true;
    void guest
      .relay(currentHostId)
      .requestOffer()
      .then((next) => {
        if (current) setOffer(next);
      });
    return () => {
      current = false;
    };
  }, [started, guest, round]);

  const acceptScan = useCallback(
    async (text: string): Promise<ScanResult> => {
      if (!guest) return 'refused';
      const result = await guest.relay(currentHostId).sendAnswer(text);
      if (result !== 'not-an-answer') setRound((n) => n + 1);
      return result;
    },
    [guest],
  );
  return { started, offer: started ? offer : null, guests: 0, acceptScan };
}
