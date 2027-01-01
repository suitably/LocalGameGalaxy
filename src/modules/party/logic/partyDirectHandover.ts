/**
 * What a device does with its listener connections when the room's host changes
 * [ID: LOGIC-PARTY-DIRECT-HANDOVER] (ADR-0015 part A on ADR-0014 path A)
 *
 * Every device whose paired server runs a room listener announces its join data as a standby
 * host (`setHostJoin`). When the room state names another host (`hostChangeFor`):
 * - this device became the host: it opens its own listener for the room;
 * - another device hosts and announces a listener: this device connects to that one;
 * - another device hosts without a listener: the direct connection is dropped and the
 *   connection services carry the room;
 * - this device was the host: it closes its host side (listener link and two-scan handshake)
 *   `HANDOVER_GRACE_MS` after the change, then follows like everyone else.
 *
 * A device that was offline or reloading during a handover sees no change. It compares its
 * remembered join data with the first one the host announces in a live presence ping and
 * reconnects if they differ. Room states do not count: they may come from storage.
 *
 * The party manager starts this for the room it is subscribed to and passes what is needed, so
 * this file does not import the manager.
 */
import { fetchRoomListener } from '../../../lib/companion/roomListenerApi';
import type { RoomListenerAccess } from '../../../lib/companion/roomListenerJoin';
import { formatDirectJoin, parseDirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { hostChangeFor } from './hostHandover';
import { isHostJoin } from './hostJoin';
import {
  currentPartyDirectHost,
  dropPartyDirectGuest,
  dropPartyDirectHost,
  openPartyDirectHost,
  recallPartyDirectJoin,
  startPartyDirectGuest,
  subscribePartyDirectLinks,
} from './partyDirectLinks';
import { closePartyQrLinks } from './partyQrLinks';
import type { PartyRoomState } from './universalPartyManager';

/**
 * The old host keeps its connections this long after the handover was published, so the state
 * that announced it still reaches the guests over them.
 */
export const HANDOVER_GRACE_MS = 1500;
/** The paired server may start its listener later: without one, ask again after this time. */
export const LISTENER_RETRY_MS = 60_000;

type Schedule = (run: () => void, ms: number) => () => void;
const withTimeout: Schedule = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

export interface PartyDirectHandoverOptions {
  roomId: string;
  myId: string;
  /** The host this device knows when the watch starts (null before the first room state). */
  hostId: string | null;
  /** Calls back with every room state; returns unsubscribe. */
  onState: (listener: (state: PartyRoomState) => void) => () => void;
  /** Calls back with the `hostJoin` of every presence ping the host sends; returns unsubscribe. */
  onHostPing: (listener: (hostJoin: string | undefined) => void) => () => void;
  /** Announces this device as a standby host, or takes the announcement back. */
  setHostJoin: (join: string | null, library?: boolean) => void;
  findListener?: () => Promise<RoomListenerAccess | null>;
  /** Runs `run` after `ms`; returns cancel. For tests. */
  schedule?: Schedule;
}

/** Starts the reaction for one room; the returned function ends it. */
export function watchPartyDirectHandover(options: PartyDirectHandoverOptions): () => void {
  const { roomId, myId, onState, onHostPing, setHostJoin } = options;
  const canLink = typeof RTCPeerConnection !== 'undefined';
  let stopped = false;
  let previousHostId = options.hostId;
  const schedule = options.schedule ?? withTimeout;
  const findListener = options.findListener ?? fetchRoomListener;
  let cancelRetry: (() => void) | null = null;
  let cancelClose: (() => void) | null = null;
  // The answer also says whether this device can host through a listener. A found listener is
  // kept; without one the server is asked again later.
  let listener: Promise<RoomListenerAccess | null> = Promise.resolve(null);
  const askListener = () => {
    listener = canLink ? findListener() : Promise.resolve(null);
    void listener.then((access) => {
      if (stopped) return;
      // The app's own listener brings its socket along; it has no companion server behind it.
      if (access) setHostJoin(formatDirectJoin(access.join), !access.createSocket);
      else setHostJoin(null);
      if (!access && canLink) cancelRetry = schedule(askListener, LISTENER_RETRY_MS);
    });
  };
  askListener();

  /** Connects to the new host's listener, or drops the direct connection if it has none. */
  const follow = (joinValue: string | null) => {
    const join = parseDirectJoin(joinValue);
    if (!join) {
      dropPartyDirectGuest();
      return;
    }
    // Already connected to that listener (the invite link named it): keep the connection.
    const current = recallPartyDirectJoin(roomId);
    if (current && formatDirectJoin(current) === joinValue) return;
    startPartyDirectGuest(roomId, myId, join);
  };

  // The listener restarted with other join data while this device hosts.
  const unsubscribeLinks = subscribePartyDirectLinks(() => {
    const host = currentPartyDirectHost(roomId);
    if (host) setHostJoin(formatDirectJoin(host.join));
  });

  // A handover this device missed shows as no change (#1137). Open until the host announces a
  // listener. Only a presence ping counts, it is never cached or retained.
  let checkMissed = canLink;
  const unsubscribePing = onHostPing((announced) => {
    if (stopped || !checkMissed) return;
    // Only a guest that has join data: joining is the invite link's job.
    if (!recallPartyDirectJoin(roomId)) {
      checkMissed = false;
      return;
    }
    // No (usable) announcement keeps the connection as it is.
    if (!isHostJoin(announced) || !parseDirectJoin(announced)) return;
    checkMissed = false;
    follow(announced);
  });

  const unsubscribe = onState((state) => {
    if (stopped || state.roomId !== roomId) return;
    const change = hostChangeFor(previousHostId, state, myId);
    // The first host named only tells who hosts; joining then is the invite link's job. A guest
    // that just arrived has states with an empty host id before that, which name nobody.
    const isHandover = Boolean(previousHostId);
    previousHostId = state.hostId || previousHostId;
    if (change.kind === 'none' || !isHandover || !canLink) return;
    checkMissed = false;
    cancelClose?.();
    cancelClose = null;
    if (change.kind === 'became-host') {
      dropPartyDirectGuest();
      void listener.then((access) => {
        if (!stopped && access && previousHostId === myId)
          openPartyDirectHost(roomId, myId, access);
      });
      return;
    }
    const joinValue = change.kind === 'relink' ? change.join : null;
    if (!change.stoppedHosting) {
      follow(joinValue);
      return;
    }
    cancelClose = schedule(() => {
      if (stopped || previousHostId === myId) return;
      // Both host sides: the listener link and the two-scan handshake (ADR-0014 path B).
      dropPartyDirectHost();
      closePartyQrLinks();
      follow(joinValue);
    }, HANDOVER_GRACE_MS);
  });

  return () => {
    stopped = true;
    cancelRetry?.();
    cancelClose?.();
    unsubscribe();
    unsubscribePing();
    unsubscribeLinks();
    setHostJoin(null);
  };
}
