import type { WebRTCHostManagerCallbacks } from '../../../lib/webrtc';
import { clientRolesStore } from '../logic/clientRolesStore';
import { WebRTCMicManager, type MicRemotePeer } from './WebRTCMicManager';

/**
 * The Melodiq host's phones. A role counts only for the phone it was given to: a device id that no
 * phone proved before (`lib/webrtc/logic/deviceSecrets.ts`) starts as a guest (#2190).
 */
export const createMicManager = (
  partyId: string,
  trackerUrls: string[],
  callbacks?: WebRTCHostManagerCallbacks<MicRemotePeer>,
) =>
  new WebRTCMicManager(partyId, trackerUrls, {
    ...callbacks,
    onNewDevice: (deviceId) => clientRolesStore.forget(deviceId),
  });
