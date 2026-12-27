/**
 * A party room's connection through the host device's room listener, for the lobby screen
 * [ID: HOOK-PARTY-DIRECT-JOIN] (ADR-0014 path A)
 *
 * Host: `usePartyDirectHost` asks the paired server on this device for a listener and, if there
 * is one, gives the join data for the invite link. Guest: `usePartyDirectGuest` connects with the
 * join data of the invite link it was opened with, or with the data it remembers after a reload.
 * The connections themselves live in `partyDirectLinks.ts`.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchRoomListener } from '../../../lib/companion/roomListenerApi';
import { readDirectJoin, type DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { parseGameUrlParams } from '../../sharing';
import {
  currentPartyDirectGuest,
  currentPartyDirectHost,
  openPartyDirectHost,
  recallPartyDirectJoin,
  startPartyDirectGuest,
  subscribePartyDirectLinks,
  type PartyDirectGuestSnapshot,
  type PartyDirectHostSnapshot,
} from '../logic/partyDirectLinks';
import { withoutOffer } from '../logic/qrJoin';
import { universalPartyManager } from '../logic/universalPartyManager';

const NO_HOST: PartyDirectHostSnapshot = { state: 'idle', guests: 0 };
const noSubscription = () => () => undefined;
const canLinkDirectly = (): boolean => typeof RTCPeerConnection !== 'undefined';

export interface PartyDirectHostView extends PartyDirectHostSnapshot {
  /** False until the server was asked; the QR code should not flip to another content before. */
  checked: boolean;
  /** Join data for the invite link, or null when this device has no listener. */
  join: DirectJoin | null;
}

/**
 * Host side. Asks once per room while `active`, and again when `askAgain` changes (the server
 * may have started meanwhile); the listener connection then stays for the room.
 * On a guest (`isHost` false) nothing is asked: `join` is the data the guest itself joined with,
 * so its invite QR lets the next player join the same way.
 */
export function usePartyDirectHost(
  roomId: string,
  isHost: boolean,
  active: boolean,
  askAgain?: boolean,
): PartyDirectHostView {
  const host = useSyncExternalStore(subscribePartyDirectLinks, () =>
    currentPartyDirectHost(roomId),
  );
  const [checkedRoom, setCheckedRoom] = useState<string | null>(null);
  useEffect(() => {
    if (!active || !isHost) return;
    let cancelled = false;
    void fetchRoomListener().then((access) => {
      if (cancelled) return;
      if (access) openPartyDirectHost(roomId, universalPartyManager.getMyPlayerId(), access);
      setCheckedRoom(roomId);
    });
    return () => {
      cancelled = true;
    };
  }, [active, isHost, roomId, askAgain]);

  // Changes when the listener restarted with other addresses.
  const hostJoin = useSyncExternalStore(
    subscribePartyDirectLinks,
    () => currentPartyDirectHost(roomId)?.join ?? null,
  );

  const guest = useSyncExternalStore(subscribePartyDirectLinks, () =>
    currentPartyDirectGuest(roomId),
  );
  const snapshot = useSyncExternalStore(
    host?.subscribe ?? noSubscription,
    host?.getSnapshot ?? (() => NO_HOST),
  );
  if (!isHost) {
    return { ...NO_HOST, checked: true, join: guest ? recallPartyDirectJoin(roomId) : null };
  }
  return {
    ...snapshot,
    checked: host !== null || checkedRoom === roomId,
    join: hostJoin,
  };
}

/**
 * The join data for `roomId`: from the link this page was opened with, else remembered. With
 * join data in the link, a two-scan offer in the same link is dropped from the address bar.
 */
function findJoin(roomId: string): DirectJoin | null {
  const fromLink = readDirectJoin(parseGameUrlParams());
  if (fromLink) {
    const { pathname, search, hash } = window.location;
    const cleaned = withoutOffer(hash);
    if (cleaned !== hash) {
      window.history.replaceState(window.history.state, '', pathname + search + cleaned);
    }
  }
  return fromLink ?? recallPartyDirectJoin(roomId);
}

export interface PartyDirectGuestView {
  /** True when this device joins through a listener; the two-scan path is then not needed. */
  wanted: boolean;
  link: PartyDirectGuestSnapshot | null;
}

/** Guest side. */
export function usePartyDirectGuest(roomId: string, isHost: boolean): PartyDirectGuestView {
  const guest = useSyncExternalStore(subscribePartyDirectLinks, () =>
    currentPartyDirectGuest(roomId),
  );
  // Decided on the first render, so the two-scan hook next to this one can stand back at once.
  const [join] = useState(() => (isHost || !canLinkDirectly() ? null : findJoin(roomId)));
  useEffect(() => {
    if (!join || isHost || currentPartyDirectGuest(roomId)) return;
    startPartyDirectGuest(roomId, universalPartyManager.getMyPlayerId(), join);
  }, [roomId, isHost, join]);

  const link = useSyncExternalStore(
    guest?.subscribe ?? noSubscription,
    guest?.getSnapshot ?? (() => null),
  );
  return { wanted: join !== null, link };
}
