/**
 * The certificate at the other end of a connection [ID: LOGIC-WEBRTC-CONNECTION-CERTIFICATE] (#2214)
 *
 * The browser completes a WebRTC connection only with a peer that holds the private key of the
 * certificate named by the fingerprint in its offer (DTLS). So once data arrives, the fingerprint
 * says who sent it, whoever passed the offer on.
 */
import type { SignalData } from '@thaunknown/simple-peer/lite.js';

/** SHA-256 fingerprint, 64 lower-case hex digits: how certificates are named here. */
const FINGERPRINT = /^[0-9a-f]{64}$/;
const SDP_LINE = /^a=fingerprint:sha-256 ((?:[0-9a-f]{2}:){31}[0-9a-f]{2})$/i;

export const parseFingerprint = (value: unknown): string | undefined =>
  typeof value === 'string' && FINGERPRINT.test(value) ? value : undefined;

/**
 * The one certificate `sdp` allows; `undefined` if it names none, several, or one in a form this
 * app does not read: which of them the browser would accept is then not certain.
 */
export function certificateIn(sdp: unknown): string | undefined {
  if (typeof sdp !== 'string') return undefined;
  const lines = sdp.split(/[\r\n]+/).filter((line) => /fingerprint/i.test(line));
  const named = new Set(
    lines.map((line) => SDP_LINE.exec(line.trimEnd())?.[1].replace(/:/g, '').toLowerCase()),
  );
  return named.size === 1 ? [...named][0] : undefined;
}

/**
 * Whether `signal` leaves a connection with the certificate it started with. A later offer could
 * name another one and so hand an accepted phone's connection to somebody else.
 */
export function keepsCertificate(signal: SignalData, certificate: string | undefined): boolean {
  // The peer would parse a string itself, past this check
  if (typeof signal !== 'object' || signal === null) return false;
  const { sdp } = signal as { sdp?: unknown };
  return !sdp || certificateIn(sdp) === certificate;
}
