import type { PeerIdentity } from '../peerRegistry';
import type { WireMessage } from '../trackerProtocol';
import { parseFingerprint } from './connectionCertificate';
import { parseSecret } from './deviceSecrets';

/** Longest name the host takes from a phone; the lobby's own field allows 20. */
export const MAX_PEER_NAME_LENGTH = 40;

/** The ids the app creates (`p_…`, `dev_<uuid>`, `screen-<uuid>`, a plain UUID) all fit. */
const DEVICE_ID = /^[\w-]{1,64}$/;

function parseName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cut = value.trim().slice(0, MAX_PEER_NAME_LENGTH);
  // The cut may leave the first half of an emoji behind
  return cut.replace(/[\uD800-\uDBFF]$/, '').trimEnd() || undefined;
}

function parseHue(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  // 360 stays: the phone's colour slider ends there, and games read hue 0 as "no colour chosen"
  return value >= 0 && value <= 360 ? value : ((value % 360) + 360) % 360;
}

/**
 * The identity in a phone's `identify` message. The message is parsed JSON from anyone who knows
 * the party code, so its field types are only a claim: a field of the wrong type or format is
 * left out, a long name is cut.
 */
export function parsePeerIdentity(msg: WireMessage): PeerIdentity {
  const deviceId: unknown = msg.deviceId;
  return {
    name: parseName(msg.name),
    hue: parseHue(msg.hue),
    deviceId: typeof deviceId === 'string' && DEVICE_ID.test(deviceId) ? deviceId : undefined,
    secret: parseSecret(msg.secret),
    secretHash: parseFingerprint(msg.secretHash),
    certificate: parseFingerprint(msg.certificate),
  };
}
