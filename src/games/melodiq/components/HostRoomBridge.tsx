import React, { useEffect } from 'react';
import { useWebRTC } from '../audio/webRTCContextCore';
import { useHostQueueRoom } from '../hooks/useHostQueueRoom';
import { useHostRoomServices } from '../hooks/useHostRoomServices';
import { useStarPhones } from '../hooks/useStarPhones';
import { useRoomInRoute } from '../hooks/useHostRoom';
import { QueueCarryOffer } from './QueueCarryOffer';
import { getHelperUrl } from '../../../lib/companion/companionSettings';

/**
 * Host side for phones (renders only the queue take-over question): queue room, library search, remote host settings for
 * admin phones, phone feedback, phones over the room's star and the direct
 * `helper_config.get` reply.
 */
export const HostRoomBridge: React.FC = () => {
  const { manager } = useWebRTC();
  useHostQueueRoom();
  useHostRoomServices();
  useStarPhones();
  useRoomInRoute();

  // Listen for commands
  useEffect(() => {
    if (!manager) return;

    const handleMessage = (peerId: string, data: unknown) => {
      if ((data as { type?: unknown } | null)?.type !== 'helper_config.get') return;
      // Direct reply (not a room event, #813): the helper URL lets the phone load
      // songs through the WebRTC proxy; it is the trigger for the phone's useSongs. Never the
      // token: the phone's requests run on the host, so the key stays here (#1735).
      const helperUrl = getHelperUrl();
      if (!helperUrl) return;
      manager.sendToPeer(peerId, { type: 'helper_config', url: helperUrl });
    };

    manager.on('message', handleMessage);

    return () => {
      manager.off('message', handleMessage);
    };
  }, [manager]);

  return <QueueCarryOffer />;
};
