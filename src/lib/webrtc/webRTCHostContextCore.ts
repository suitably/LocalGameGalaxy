import { createContext, useContext } from 'react';
import type { RemotePeerBase, WebRTCHostManager } from './WebRTCHostManager';
import { DEFAULT_PUBLIC_TRACKERS, type TrackerItem } from './trackerTypes';

export { DEFAULT_PUBLIC_TRACKERS, type TrackerItem };

export interface WebRTCHostContextType<
  T extends RemotePeerBase = RemotePeerBase,
  M extends WebRTCHostManager<T> = WebRTCHostManager<T>,
> {
  manager: M | null;
  /** Connected players (phones); screens are listed in `screenPeers` instead. */
  peers: T[];
  /** Connected read-only screens (a TV showing the game, `logic/screenPeer.ts`). */
  screenPeers: T[];
  activePeers: T[];
  inactivePeers: T[];
  togglePeerActive: (peerId: string) => void;
  partyId: string;
  regeneratePartyId: () => void;
  trackerUrls: string[];
  activeTrackerUrls: string[];
  disabledTrackerUrls: string[];
  allTrackers: TrackerItem[];
  toggleTrackerActive: (url: string, enabled?: boolean) => void;
  addTrackerUrl: (url: string) => void;
  removeTrackerUrl: (url: string) => void;
  restoreDefaultTrackers: () => void;
}

// The context holds the base shapes: a provider's peer type `T` and manager type `M` cannot be
// named here. `eraseHostContext` (provider) and `useWebRTCHost<T, M>()` (consumer) are the only
// two places that convert between the base shapes and the provider's own types.
export const WebRTCHostContext = createContext<WebRTCHostContextType | null>(null);

/** Widens a provider's context value to the base shapes the context stores. */
export function eraseHostContext<T extends RemotePeerBase, M extends WebRTCHostManager<T>>(
  value: WebRTCHostContextType<T, M>,
): WebRTCHostContextType {
  return value as unknown as WebRTCHostContextType;
}

export function useWebRTCHost<
  T extends RemotePeerBase = RemotePeerBase,
  M extends WebRTCHostManager<T> = WebRTCHostManager<T>,
>() {
  const context = useContext(WebRTCHostContext);
  if (!context) {
    throw new Error('useWebRTCHost must be used within a WebRTCHostProvider');
  }
  return context as unknown as WebRTCHostContextType<T, M>;
}
