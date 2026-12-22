/**
 * What a directly connected device does when the host device is gone without a handover
 * [ID: LOGIC-PARTY-HOST-LOSS] (ADR-0015 part A on ADR-0014 path A)
 *
 * On a room without a connection service nothing reaches the other players once the host is gone,
 * so the takeover rule (`shouldTakeOverHost`) has nobody to hear. This brings them together
 * again: when the host has been silent for `HOST_TIMEOUT_MS` and the direct connection to it has
 * been down for `LINK_DOWN_MS` (a phone that was just locked gets the time to reconnect), every
 * device goes through the same list in steps of `RELINK_STEP_MS` — each standby
 * host in the order of `rankHosts`, then the old host, which may only have been unreachable for
 * a while. On its own step a standby host opens its listener; the others connect to it. Once it
 * hears them, the takeover rule makes it host. A device stays on a step while it is connected.
 * Rooms without a standby host are left alone.
 *
 * `partyDirectHandover.ts` takes over from here as soon as the room state names the new host.
 */
import { fetchRoomListener } from '../../../lib/companion/roomListenerApi';
import {
  formatDirectJoin,
  parseDirectJoin,
  type DirectJoin,
} from '../../../lib/webrtc/logic/directJoin';
import { standbyHosts } from './hostHandover';
import {
  currentPartyDirectGuest,
  currentPartyDirectHost,
  dropPartyDirectGuest,
  dropPartyDirectHost,
  openPartyDirectHost,
  recallPartyDirectJoin,
  startPartyDirectGuest,
} from './partyDirectLinks';
import { HOST_TIMEOUT_MS, rankHosts } from './partySession';
import type { PartyRoomState } from './universalPartyManager';

/** The direct connection must be seen down this long before a device leaves the host. */
export const LINK_DOWN_MS = 10_000;
/** How long a device tries one step (a standby host or the old host) without a connection. */
export const RELINK_STEP_MS = 30_000;

/** One step: a listener to connect to, or this device's own turn to host. */
export type HostLossStep = { kind: 'connect'; join: string } | { kind: 'host' };

/**
 * The steps for `myId` after the host is gone; `original` is the join data of the lost host.
 * Empty when the room lists no standby host.
 */
export function hostLossSteps(
  state: PartyRoomState,
  myId: string,
  original: string,
): HostLossStep[] {
  const standbys = rankHosts(state.players, standbyHosts(state));
  if (standbys.length === 0) return [];
  const steps: HostLossStep[] = standbys.map((p) =>
    p.id === myId ? { kind: 'host' } : { kind: 'connect', join: p.hostJoin as string },
  );
  if (!steps.some((s) => s.kind === 'connect' && s.join === original)) {
    steps.push({ kind: 'connect', join: original });
  }
  return steps;
}

type ListenerAccess = { join: DirectJoin; controlUrl: string };

export interface PartyHostLossWatch {
  /** Call regularly (presence heartbeat) with the state and when the host was last heard. */
  tick: (state: PartyRoomState, hostHeardAt: number | null, now: number) => void;
  stop: () => void;
}

interface Loss {
  hostId: string;
  original: string;
  index: number;
  step: HostLossStep;
  /** Start of the step, or the last tick with a connection. */
  since: number;
}

export function createPartyHostLossWatch(options: {
  roomId: string;
  myId: string;
  findListener?: () => Promise<ListenerAccess | null>;
}): PartyHostLossWatch {
  const { roomId, myId } = options;
  const findListener = options.findListener ?? fetchRoomListener;
  let loss: Loss | null = null;
  /** Since when the connection to the host is seen down, before any step. */
  let downSince: number | null = null;

  const connected = (step: HostLossStep): boolean =>
    step.kind === 'host'
      ? (currentPartyDirectHost(roomId)?.getSnapshot().guests ?? 0) > 0
      : currentPartyDirectGuest(roomId)?.getSnapshot().state === 'open';

  const connect = (value: string) => {
    dropPartyDirectHost();
    const join = parseDirectJoin(value);
    if (join) startPartyDirectGuest(roomId, myId, join);
  };

  const enter = (current: Loss) => {
    if (current.step.kind === 'connect') {
      connect(current.step.join);
      return;
    }
    dropPartyDirectGuest();
    void findListener().then((access) => {
      // Only while this step still runs: the old host may be back by now.
      if (access && loss === current) openPartyDirectHost(roomId, myId, access);
    });
  };

  const start = (state: PartyRoomState, hostHeardAt: number | null, now: number) => {
    const join = recallPartyDirectJoin(roomId);
    // Only a device that reached the host directly has to move its connection.
    if (!join || currentPartyDirectGuest(roomId)?.getSnapshot().state === 'open') {
      downSince = null;
      return;
    }
    downSince ??= now;
    if (now - downSince < LINK_DOWN_MS || now - (hostHeardAt ?? now) < HOST_TIMEOUT_MS) return;
    const original = formatDirectJoin(join);
    if (!original) return;
    const step = hostLossSteps(state, myId, original)[0];
    if (!step) return;
    loss = { hostId: state.hostId, original, index: 0, step, since: now };
    enter(loss);
  };

  const tick: PartyHostLossWatch['tick'] = (state, hostHeardAt, now) => {
    if (typeof RTCPeerConnection === 'undefined' || state.roomId !== roomId) return;
    // Another host was named: the handover reaction moves the connections.
    if (loss && state.hostId !== loss.hostId) loss = null;
    const silent = hostHeardAt !== null && now - hostHeardAt >= HOST_TIMEOUT_MS;
    if (!loss) {
      // The link is watched from the start, so its time counts alongside the silence.
      if (state.hostId !== myId) start(state, hostHeardAt, now);
      return;
    }
    if (!silent) {
      // The host is back: return to it.
      const { step, original } = loss;
      loss = null;
      if (step.kind === 'host' || step.join !== original) connect(original);
      return;
    }
    if (connected(loss.step)) {
      loss.since = now;
      return;
    }
    if (now - loss.since < RELINK_STEP_MS) return;
    const steps = hostLossSteps(state, myId, loss.original);
    if (steps.length === 0) return;
    const index = (loss.index + 1) % steps.length;
    loss = { ...loss, index, step: steps[index], since: now };
    enter(loss);
  };

  return {
    tick,
    stop: () => {
      loss = null;
      downSince = null;
    },
  };
}
