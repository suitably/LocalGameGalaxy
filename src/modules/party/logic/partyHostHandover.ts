/**
 * What a device does with its connections when the room's host changes
 * [ID: LOGIC-PARTY-HOST-HANDOVER-LINKS] (ADR-0015)
 *
 * `hostHandover.ts` decides who the host is; this file moves the connections: the new host opens
 * its listener for the room, everyone else connects to that listener with the join data from the
 * new host's player entry (`hostJoin`), and the old host closes its side a moment later, so the
 * state that announced the change still reaches the guests. It also announces this device as a
 * standby host when its paired server runs a listener.
 */
import { fetchRoomListener } from '../../../lib/companion/roomListenerApi';
import { formatDirectJoin, parseDirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { hostChangeFor, type HostChange } from './hostHandover';
import {
  closePartyDirectGuest,
  closePartyDirectHost,
  recallPartyDirectJoin,
  resumePartyDirectLinks,
  startPartyDirectGuest,
} from './partyDirectLinks';
import { closePartyQrLinks } from './partyQrLinks';
import { universalPartyManager, type PartyRoomState } from './universalPartyManager';

/** The old host keeps its connections this long after the handover was published. */
export const HANDOVER_GRACE_MS = 1500;

export interface HandoverLinks {
  /** This device hosts now: open its listener for the room, if it has one. */
  openHost(roomId: string, selfId: string): void;
  /** This device hosted until now: close its host side (listener link and QR handshake). */
  closeHost(roomId: string): void;
  /** Connect as a guest to the listener named by `join`, unless already connected to it. */
  linkTo(roomId: string, selfId: string, join: string): void;
  /** The new host has no listener: drop the guest connection, the brokers carry the room. */
  unlink(roomId: string): void;
}

const realLinks: HandoverLinks = {
  openHost(roomId, selfId) {
    closePartyDirectGuest(roomId);
    resumePartyDirectLinks(roomId, selfId, true);
  },
  closeHost(roomId) {
    closePartyDirectHost(roomId);
    closePartyQrLinks();
  },
  linkTo(roomId, selfId, join) {
    const parsed = parseDirectJoin(join);
    if (!parsed || typeof RTCPeerConnection === 'undefined') return;
    const current = recallPartyDirectJoin(roomId);
    if (current && formatDirectJoin(current) === join) return;
    startPartyDirectGuest(roomId, selfId, parsed);
  },
  unlink: closePartyDirectGuest,
};

/** Applies one host change. Exported for tests; `after` schedules the old host's closing. */
export function applyHostChange(
  change: HostChange,
  roomId: string,
  selfId: string,
  links: HandoverLinks,
  after: (run: () => void, ms: number) => void,
): void {
  if (change.kind === 'none') return;
  if (change.kind === 'became-host') {
    links.openHost(roomId, selfId);
    return;
  }
  const follow = () => {
    if (change.kind === 'relink') links.linkTo(roomId, selfId, change.join);
    else links.unlink(roomId);
  };
  if (!change.stoppedHosting) {
    follow();
    return;
  }
  after(() => {
    links.closeHost(roomId);
    follow();
  }, HANDOVER_GRACE_MS);
}

/**
 * Follows the room state of `subscribe` and applies host changes. The first state of a room only
 * records its host: a device that just joined has nothing to move.
 */
export function watchHostChanges(
  subscribe: (listener: (state: PartyRoomState) => void) => () => void,
  selfId: () => string,
  links: HandoverLinks = realLinks,
  after: (run: () => void, ms: number) => void = (run, ms) => void setTimeout(run, ms),
): () => void {
  const known = new Map<string, string>();
  return subscribe((state) => {
    const previous = known.get(state.roomId) ?? null;
    if (state.hostId) known.set(state.roomId, state.hostId);
    if (previous === null) return;
    applyHostChange(hostChangeFor(previous, state, selfId()), state.roomId, selfId(), links, after);
  });
}

let watching = false;
let announcedAt = 0;
/** The paired server may start its listener later; ask again after this time. */
const ANNOUNCE_RETRY_MS = 60_000;

/**
 * Starts following host changes on this device (once per page) and announces it as a standby
 * host if its paired server runs a listener. Called by every page of a party room.
 */
export function startPartyHostHandover(now: number = Date.now()): void {
  if (!watching) {
    watching = true;
    watchHostChanges(
      (listener) => universalPartyManager.onPartyUpdate(listener),
      () => universalPartyManager.getMyPlayerId(),
    );
  }
  if (announcedAt !== 0 && now - announcedAt < ANNOUNCE_RETRY_MS) return;
  announcedAt = now;
  void fetchRoomListener().then((access) => {
    const join = access ? formatDirectJoin(access.join) : null;
    universalPartyManager.setHostJoin(join);
    if (join) announcedAt = Number.MAX_SAFE_INTEGER; // announced; no need to ask again
  });
}
