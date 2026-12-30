import type { SignalData } from '@thaunknown/simple-peer/lite.js';

/**
 * Messages the WebRTC host and phone send each other on the tracker channel and the data
 * channel (newline-delimited JSON, see `trackerProtocol.ts`). Field order is part of the wire
 * format: keep it when adding fields.
 */

/** Host → phone on the tracker channel: "this swarm member is the host of `partyId`". */
export interface HostHelloMessage {
  type: 'host_hello';
  partyId: string;
  /** Set when the host left `partyId` for this code: join there instead (`hostForwarding.ts`). */
  movedTo?: string;
}

/** Phone → host on the tracker channel: asks the host to send `host_hello` again. */
export interface ClientProbeMessage {
  type: 'client_probe';
  partyId: string | null;
  deviceId?: string;
  name?: string;
}

/** Phone → host (both channels): the player's profile. */
export interface IdentifyMessage {
  type: 'identify';
  name: string;
  hue: number;
  deviceId?: string;
  connectionId: string;
  /** Proves the device id to this party's host (`deviceSecrets.ts`); absent before #2190. */
  secret?: string;
}

/** SDP/ICE signal for one connection attempt, carried over the tracker channel. */
export interface WrappedSignal {
  connectionId: string;
  signal: SignalData;
}

/** The profile a phone announces about itself. */
export interface ClientIdentity {
  name: string;
  hue: number;
  deviceId?: string;
  /** `partySecret` of the party; goes into `identify` only. */
  secret?: string;
}

/** One NDJSON line: the JSON text of `message` plus the line terminator. */
export const encodeLine = (message: object): string => JSON.stringify(message) + '\n';

export const hostHello = (partyId: string, movedTo?: string): HostHelloMessage => ({
  type: 'host_hello',
  partyId,
  ...(movedTo ? { movedTo } : {}),
});

export const clientProbe = (
  partyId: string | null,
  identity?: Partial<ClientIdentity>,
): ClientProbeMessage => ({
  type: 'client_probe',
  partyId,
  deviceId: identity?.deviceId,
  name: identity?.name,
});

export const identifyMessage = (
  identity: ClientIdentity,
  connectionId: string,
): IdentifyMessage => ({
  type: 'identify',
  name: identity.name,
  hue: identity.hue,
  deviceId: identity.deviceId,
  connectionId,
  secret: identity.secret,
});

export const wrapSignal = (connectionId: string, signal: SignalData): WrappedSignal => ({
  connectionId,
  signal,
});
