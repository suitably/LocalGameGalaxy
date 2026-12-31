import { MqttMailboxService } from '../../sync';
import { getRoomKey } from '../../sync/roomKeys';
import { hasProof } from '../../room-game/sealed';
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
  // The ping of an app before 1.7.0 is not signed either: `PartyWire` never applies it, but the
  // lobby names the player whose app is too old (`onOldApp`).
  takesUnnumbered: (payload) => payload.type === 'PARTY_PRESENCE' && !hasProof(payload),
});
