/**
 * What a guest reads about its connection through the host's room listener
 * [ID: LOGIC-PARTY-LISTENER-NOTICE] (ADR-0014 path A)
 */
import { DIRECT_UNREACHABLE_FAILURES } from '../../../lib/webrtc/directLink/directClientLink';
import type { usePartyDirectGuest } from '../../../modules/party';

type ListenerSnapshot = ReturnType<typeof usePartyDirectGuest>['link'];

export interface ListenerNotice {
  severity: 'success' | 'info';
  key: string;
}

export function listenerNotice(link: ListenerSnapshot): ListenerNotice | null {
  if (!link || link.state === 'closed') return null;
  if (link.state === 'open') return { severity: 'success', key: 'party.direct.guestConnected' };
  // The state flips between `waiting` and `connecting` on every retry; the notice stays.
  if (link.everOpen) {
    return link.failures > 0 ? { severity: 'info', key: 'party.direct.guest_closed' } : null;
  }
  return link.failures >= DIRECT_UNREACHABLE_FAILURES
    ? { severity: 'info', key: 'party.direct.listenerUnreachable' }
    : null;
}
