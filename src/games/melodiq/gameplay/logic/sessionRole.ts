/**
 * Who a session screen is. The session props carry it as four optional booleans
 * (`isClient`, `isPassive`, `isTVMode`, `hasTv`); only these combinations occur:
 * host without TV, host with TV, phone client (passive) and TV mirror (passive).
 */
export type SessionRole =
  /** The device that scores: reads microphones, plays the audio and feeds the TV. */
  | { kind: 'host'; hasTv: boolean }
  /** A passive screen that shows what the host sends; `tvLayout` is the big-screen variant. */
  | { kind: 'mirror'; tvLayout: boolean }
  /** A remote phone: passive, runs a reduced loop on a virtual clock. */
  | { kind: 'client' };

export interface SessionRoleInput {
  isClient?: boolean;
  isPassive?: boolean;
  isTVMode?: boolean;
  hasTv?: boolean;
}

/** Undefined counts as false. `isClient` wins, then `isPassive`; the rest is a host. */
export function deriveSessionRole({
  isClient,
  isPassive,
  isTVMode,
  hasTv,
}: SessionRoleInput): SessionRole {
  if (isClient) return { kind: 'client' };
  if (isPassive) return { kind: 'mirror', tvLayout: !!isTVMode };
  return { kind: 'host', hasTv: !!hasTv };
}

export interface SessionFlags {
  /** A remote phone client. */
  isClient: boolean;
  /** Client or mirror: shows what the host sends, scores nothing. */
  isPassive: boolean;
  /** A passive screen that is not a phone client (the TV view). */
  isMirror: boolean;
  /** Only the host scores. */
  scoresLocally: boolean;
  /** The client has no audio of its own: its clock is virtual. */
  usesVirtualClock: boolean;
  /** The host sends the results to a connected TV. */
  broadcastsResults: boolean;
  /** Big-screen layout (mirror only). */
  tvLayout: boolean;
  /** The host has a TV connected: this device only controls it. */
  hostHasTv: boolean;
}

/** Stable primitives of a role, safe for effect dependency lists. */
export function sessionFlags(role: SessionRole): SessionFlags {
  const isHost = role.kind === 'host';
  const hostHasTv = role.kind === 'host' && role.hasTv;
  return {
    isClient: role.kind === 'client',
    isPassive: !isHost,
    isMirror: role.kind === 'mirror',
    scoresLocally: isHost,
    usesVirtualClock: role.kind === 'client',
    broadcastsResults: hostHasTv,
    tvLayout: role.kind === 'mirror' && role.tvLayout,
    hostHasTv,
  };
}
