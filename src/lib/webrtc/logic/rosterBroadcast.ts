import type { RemotePeerBase } from '../WebRTCHostManager';

/** Where the host's client roles come from, when a game owns them (injected by the game). */
export interface RosterRoleSource {
  /** Role of a device (or, without a device id, a peer); `undefined` reads as `guest`. */
  getRole(deviceIdOrPeerId: string): string | undefined;
  /** Calls `listener` whenever roles change; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

const DEFAULT_ROSTER_ROLE = 'guest';

type RosterTarget = { broadcast(data: unknown): void };

/** Roster entries sent to the phones; `roleOf` gets a peer's device id (or peer id). */
export function buildRoster<T extends RemotePeerBase>(
  peers: T[],
  roleOf: (peer: T) => string | undefined,
) {
  return peers.map((p) => ({
    id: p.peerId, // Legacy format expectation maybe?
    connectionId: p.connectionId,
    name: p.name,
    hue: p.hue,
    deviceId: p.deviceId,
    role: roleOf(p) || DEFAULT_ROSTER_ROLE,
  }));
}

/**
 * Broadcasts the roster now and again whenever `source` notifies. Returns the cleanup.
 * The roles are read at broadcast time, so a notification always sends the current ones.
 * Without a `source` every peer is a guest and the roster is sent once (peer changes re-run it).
 */
export function startRosterBroadcast<T extends RemotePeerBase>(
  target: RosterTarget,
  peers: T[],
  source?: RosterRoleSource,
): () => void {
  const send = () =>
    target.broadcast({
      type: 'roster.update',
      roster: buildRoster(peers, (p) => source?.getRole(p.deviceId ?? p.peerId)),
    });
  send();
  return source ? source.subscribe(send) : () => {};
}
