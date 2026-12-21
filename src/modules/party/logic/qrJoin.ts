/**
 * Texts of the two QR codes of a direct join [ID: LOGIC-PARTY-QR-JOIN] (ADR-0014 path B)
 *
 * 1. The host's invite QR is the invite link plus `o=<offerId>.<packed offer>` in the fragment.
 * 2. The guest's QR, which the host scans, is `nxa1.<offerId>.<packed answer>`.
 *
 * Both ids and packed handshakes use only `[A-Za-z0-9_-]`, so `.` separates them safely.
 */

export interface QrHandshake {
  offerId: string;
  /** Packed offer or answer (`src/lib/webrtc/logic/compactSdp.ts`). */
  packed: string;
}

const OFFER_PARAM = 'o';
const ANSWER_PREFIX = 'nxa1';
const PART = '[A-Za-z0-9_-]{1,400}';
const OFFER_VALUE = new RegExp(`^(${PART})\\.(${PART})$`);
const ANSWER_TEXT = new RegExp(`^${ANSWER_PREFIX}\\.(${PART})\\.(${PART})$`);

/** The invite link with the host's current offer; `shareUrl` already has a fragment query. */
export const withOffer = (shareUrl: string, offer: QrHandshake): string =>
  `${shareUrl}&${OFFER_PARAM}=${offer.offerId}.${offer.packed}`;

/** The offer in an opened invite link's parameters, or null. */
export function readOffer(params: URLSearchParams): QrHandshake | null {
  const match = OFFER_VALUE.exec(params.get(OFFER_PARAM) ?? '');
  return match ? { offerId: match[1], packed: match[2] } : null;
}

/**
 * `hash` without the offer parameter. An offer works once; a reload must not answer it again.
 */
export function withoutOffer(hash: string): string {
  const at = hash.indexOf('?');
  if (at < 0) return hash;
  const params = new URLSearchParams(hash.slice(at + 1));
  if (!params.has(OFFER_PARAM)) return hash;
  params.delete(OFFER_PARAM);
  const rest = params.toString();
  return rest ? `${hash.slice(0, at)}?${rest}` : hash.slice(0, at);
}

/** Text of the guest's QR code. */
export const formatAnswer = (answer: QrHandshake): string =>
  `${ANSWER_PREFIX}.${answer.offerId}.${answer.packed}`;

/** The answer in a scanned text, or null if it is some other QR code. */
export function parseAnswer(text: string): QrHandshake | null {
  const match = ANSWER_TEXT.exec(text.trim());
  return match ? { offerId: match[1], packed: match[2] } : null;
}
