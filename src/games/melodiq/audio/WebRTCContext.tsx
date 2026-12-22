import React from 'react';
import { useHostSeat } from '../../../modules/party';
import { usePartyRoomParam } from '../hooks/usePartyRoomParam';
import {
  WebRTCHostProvider,
  WebRTCHostContext,
  type WebRTCHostManagerCallbacks,
} from '../../../lib/webrtc';
import { clientRolesStore } from '../logic/clientRolesStore';
import { WebRTCMicManager, type MicRemotePeer } from './WebRTCMicManager';

const createMicManager = (
  partyId: string,
  trackerUrls: string[],
  callbacks: WebRTCHostManagerCallbacks<MicRemotePeer>,
) => {
  return new WebRTCMicManager(partyId, trackerUrls, callbacks);
};

export const WebRTCProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const room = usePartyRoomParam('room');
  // Two devices must not serve one room code: a former host stops (#1241)
  const hostedElsewhere = useHostSeat(room) === 'other';
  return (
    <WebRTCHostProvider<MicRemotePeer, WebRTCMicManager>
      gameId="melodiq"
      createManager={createMicManager}
      rosterRoles={clientRolesStore}
      fixedPartyId={room}
      suspended={hostedElsewhere}
    >
      {children}
    </WebRTCHostProvider>
  );
};

export const WebRTCMockProvider: React.FC<{
  children: React.ReactNode;
  partyId?: string;
  activeTrackerUrls?: string[];
}> = ({ children, partyId = '', activeTrackerUrls = [] }) => {
  return (
    <WebRTCHostContext.Provider
      value={{
        manager: null,
        peers: [],
        screenPeers: [],
        activePeers: [],
        inactivePeers: [],
        togglePeerActive: () => {},
        partyId,
        regeneratePartyId: () => {},
        trackerUrls: activeTrackerUrls,
        activeTrackerUrls,
        disabledTrackerUrls: [],
        allTrackers: [],
        toggleTrackerActive: () => {},
        addTrackerUrl: () => {},
        removeTrackerUrl: () => {},
        restoreDefaultTrackers: () => {},
      }}
    >
      {children}
    </WebRTCHostContext.Provider>
  );
};
