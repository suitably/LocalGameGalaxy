/**
 * Which invite link a device hands out [ID: LOGIC-PARTY-INVITE-URL] (ADR-0014)
 */
import { withDirectJoin, type DirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { withOffer, type QrHandshake } from './qrJoin';

/**
 * `shareUrl` plus the listener's join data if there is a listener, else plus the two-scan offer
 * if one is given, else unchanged. Leave `offer` out for a link that is copied: it works once.
 */
export function inviteUrlFor(
  shareUrl: string,
  join: DirectJoin | null,
  offer: QrHandshake | null = null,
): string {
  if (join) return withDirectJoin(shareUrl, join);
  return offer ? withOffer(shareUrl, offer) : shareUrl;
}
