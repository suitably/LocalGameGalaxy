/**
 * The lobby's remote transport: brokers, or the room's WebRTC star [ID: PARTY-LOBBY-LINK]
 *
 * `universalPartyManager` syncs a room over BroadcastChannel plus this object. It behaves like
 * `partyMailbox`, and once the room has a QR-signaled star (`setRoomStar`, ADR-0014) the same
 * messages travel over it (`createStarAwareMailbox`).
 */
import { createStarAwareMailbox } from '../../room-game';
import { partyMailbox } from './partyMailbox';
import type { PartySyncEnvelope } from './universalPartyManager';

const CHANNEL_PREFIX = 'party_';

const isEnvelope = (msg: unknown): msg is PartySyncEnvelope =>
  typeof msg === 'object' && msg !== null && 'roomId' in msg;

export const partyLobbyLink = createStarAwareMailbox<PartySyncEnvelope>({
  mailbox: partyMailbox,
  roomOf: (channelId) => channelId.slice(CHANNEL_PREFIX.length),
  isMessage: isEnvelope,
  // As on the brokers: the last room state is kept for late joiners, presence pings are not.
  retain: (msg) => msg.type !== 'PARTY_PRESENCE',
});
