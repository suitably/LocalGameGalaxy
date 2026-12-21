/**
 * What a device does with its listener connections when the room's host changes
 * [ID: LOGIC-PARTY-DIRECT-HANDOVER] (ADR-0015 part A on ADR-0014 path A)
 *
 * Every device whose paired server runs a room listener announces its join data as a standby
 * host (`setHostJoin`). When the room state names another host (`hostChangeFor`):
 * - this device became the host: it opens its own listener for the room;
 * - another device hosts and announces a listener: this device connects to that one;
 * - another device hosts without a listener: the direct connection is dropped and the
 *   connection services carry the room.
 *
 * The party manager starts this for the room it is subscribed to and passes what is needed, so
 * this file does not import the manager.
 */
import { fetchRoomListener } from '../../../lib/companion/roomListenerApi';
import {
  formatDirectJoin,
  parseDirectJoin,
  type DirectJoin,
} from '../../../lib/webrtc/logic/directJoin';
import { hostChangeFor } from './hostHandover';
import {
  dropPartyDirectGuest,
  dropPartyDirectHost,
  openPartyDirectHost,
  startPartyDirectGuest,
} from './partyDirectLinks';
import type { PartyRoomState } from './universalPartyManager';

type ListenerAccess = { join: DirectJoin; controlUrl: string };

export interface PartyDirectHandoverOptions {
  roomId: string;
  myId: string;
  /** The host this device knows when the watch starts (null before the first room state). */
  hostId: string | null;
  /** Calls back with every room state; returns unsubscribe. */
  onState: (listener: (state: PartyRoomState) => void) => () => void;
  /** Announces this device as a standby host, or takes the announcement back. */
  setHostJoin: (join: string | null) => void;
  findListener?: () => Promise<ListenerAccess | null>;
}

/** Starts the reaction for one room; the returned function ends it. */
export function watchPartyDirectHandover(options: PartyDirectHandoverOptions): () => void {
  const { roomId, myId, onState, setHostJoin } = options;
  const canLink = typeof RTCPeerConnection !== 'undefined';
  let stopped = false;
  let previousHostId = options.hostId;
  // Asked once: the answer also says whether this device can host through a listener.
  const listener: Promise<ListenerAccess | null> = canLink
    ? (options.findListener ?? fetchRoomListener)()
    : Promise.resolve(null);
  void listener.then((access) => {
    if (!stopped) setHostJoin(access ? formatDirectJoin(access.join) : null);
  });

  const unsubscribe = onState((state) => {
    if (stopped || state.roomId !== roomId) return;
    const change = hostChangeFor(previousHostId, state, myId);
    // The first state only tells who hosts; joining then is the invite link's job.
    const isHandover = previousHostId !== null;
    previousHostId = state.hostId;
    if (change.kind === 'none' || !isHandover || !canLink) return;
    if (change.kind === 'became-host') {
      dropPartyDirectGuest();
      void listener.then((access) => {
        if (!stopped && access && previousHostId === myId)
          openPartyDirectHost(roomId, myId, access);
      });
      return;
    }
    if (change.stoppedHosting) dropPartyDirectHost();
    const join = change.kind === 'relink' ? parseDirectJoin(change.join) : null;
    if (join) startPartyDirectGuest(roomId, myId, join);
    else dropPartyDirectGuest();
  });

  return () => {
    stopped = true;
    unsubscribe();
    setHostJoin(null);
  };
}
