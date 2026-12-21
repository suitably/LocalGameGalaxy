/**
 * The lobby's remote transport: brokers, or the room's WebRTC star [ID: PARTY-LOBBY-LINK]
 *
 * `universalPartyManager` syncs a room over BroadcastChannel plus this object. It behaves like
 * `partyMailbox`, and once the room has a QR-signaled star (`setRoomStar`, ADR-0014) the same
 * messages travel over it: a linked guest uses the star only, the host uses both and passes
 * messages between star guests and broker guests.
 */
import type { SyncMailbox } from '../../sync';
import { createStarAwareTransport, type RoomTransport } from '../../room-game';
import { partyMailbox } from './partyMailbox';
import type { PartySyncEnvelope } from './universalPartyManager';

const CHANNEL_PREFIX = 'party_';

const isEnvelope = (msg: unknown): msg is PartySyncEnvelope =>
  typeof msg === 'object' && msg !== null && 'roomId' in msg;

/** `partyMailbox` in the shape the star wrapper needs. */
const brokers: RoomTransport = {
  publish(channel, msg) {
    if (!isEnvelope(msg)) return;
    partyMailbox.publish(channel, msg).catch((err) => {
      console.warn('[PartyLobbyLink] MQTT publish failed:', err);
    });
  },
  subscribe: (channel, fn) => partyMailbox.subscribe(channel, (payload) => fn(payload)),
};

const transports = new Map<string, RoomTransport>();

function transportOf(channelId: string): RoomTransport {
  let transport = transports.get(channelId);
  if (!transport) {
    transport = createStarAwareTransport(channelId.slice(CHANNEL_PREFIX.length), brokers, brokers, {
      // The lobby hears its own messages over its BroadcastChannel already.
      guestEcho: false,
      // As on the brokers: the last room state is kept for late joiners, presence pings are not.
      retain: (msg) => isEnvelope(msg) && msg.type !== 'PARTY_PRESENCE',
    });
    transports.set(channelId, transport);
  }
  return transport;
}

export const partyLobbyLink: SyncMailbox<PartySyncEnvelope> = {
  publish(channelId, payload) {
    transportOf(channelId).publish(channelId, payload);
    return Promise.resolve(true);
  },
  subscribe(channelId, listener) {
    return transportOf(channelId).subscribe(channelId, (msg) => {
      if (isEnvelope(msg)) void listener(msg, channelId, Date.now());
    });
  },
};
