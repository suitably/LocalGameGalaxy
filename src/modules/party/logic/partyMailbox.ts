import { MqttMailboxService } from '../../sync';
import { getRoomKey } from '../../sync/roomKeys';
import type { PartyMessage } from './partyWire';

const CHANNEL_PREFIX = 'party_';

export const partyMailbox = new MqttMailboxService<PartyMessage>({
  topicPrefix: 'lgg/party',
  // Channel `party_<room>`: the room's key from the invite link (ADR 0009).
  keyFor: (channelId) =>
    channelId.startsWith(CHANNEL_PREFIX)
      ? getRoomKey(channelId.slice(CHANNEL_PREFIX.length))
      : null,
  // A late joiner needs the last room state; everything else is live traffic.
  retain: (payload) => payload.type === undefined,
});
