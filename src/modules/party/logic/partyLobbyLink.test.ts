import { describe, expect, it, vi } from 'vitest';
import { FakeNetwork } from '../../../lib/webrtc/qrLink/fakePeerConnection';
import { QrClientLink } from '../../../lib/webrtc/qrLink/qrClientLink';
import { QrHostLink } from '../../../lib/webrtc/qrLink/qrHostLink';
import { isRoomStarConnected, setRoomStar } from '../../room-game';
import { ensureRoomKey, getRoomKey, MqttMailboxService } from '../../sync';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { partyLobbyLink } from './partyLobbyLink';
import type { PartyMessage } from './partyWire';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const timing = { settleMs: 1, maxMs: 5 };
const ping = (roomId: string, id: string) =>
  ({ type: 'PARTY_PRESENCE', roomId, player: { id, name: id } }) as PartyMessage;
const roomState = (roomId: string, n: number) =>
  ({ roomId, hostId: 'host', players: [], n }) as unknown as PartyMessage;

/** This device is the host of `roomId`; guests link over fake peer connections. */
function hostOf(roomId: string) {
  ensureRoomKey(roomId, 'session');
  const channel = `party_${roomId}`;
  const topic = `lgg/party/${channel}`;
  const network = new FakeNetwork();
  const hostLink = new QrHostLink({ createPeer: network.createPeer, gatherTiming: timing });
  const heard: PartyMessage[] = [];
  partyLobbyLink.subscribe(channel, (msg) => void heard.push(msg));

  const linkGuest = async (deviceId: string) => {
    const link = new QrClientLink({
      deviceId,
      createPeer: network.createPeer,
      gatherTiming: timing,
    });
    const got: unknown[] = [];
    link.onMessage((data) => got.push((data as { msg: unknown }).msg));
    const offer = await hostLink.createOffer();
    await hostLink.acceptAnswer(offer!.offerId, (await link.answer(offer!.packed))!);
    return { link, got };
  };
  const onBroker = () => fakeBroker.on(topic).length;
  return { channel, topic, hostLink, heard, linkGuest, onBroker };
}

describe('party lobby over the QR-signaled star', () => {
  it('is the party mailbox while the room has no star', async () => {
    const { channel, onBroker } = hostOf('LOBBY0');
    expect(isRoomStarConnected('LOBBY0')).toBe(false);
    await partyLobbyLink.publish(channel, ping('LOBBY0', 'host'));
    await vi.waitFor(() => expect(onBroker()).toBe(1));
  });

  it('sends the host’s lobby messages to star guests and to the brokers', async () => {
    const { channel, hostLink, linkGuest, onBroker } = hostOf('LOBBY1');
    setRoomStar('LOBBY1', { role: 'host', manager: hostLink, selfId: 'host' });
    expect(isRoomStarConnected('LOBBY1')).toBe(true);
    const anna = await linkGuest('anna');

    await partyLobbyLink.publish(channel, roomState('LOBBY1', 1));
    expect(anna.got).toEqual([roomState('LOBBY1', 1)]);
    await vi.waitFor(() => expect(onBroker()).toBe(1));
  });

  it('hears a star guest, relays it to the other guests and passes it to the brokers', async () => {
    const { channel, hostLink, heard, linkGuest, onBroker } = hostOf('LOBBY2');
    setRoomStar('LOBBY2', { role: 'host', manager: hostLink, selfId: 'host' });
    const anna = await linkGuest('anna');
    const ben = await linkGuest('ben');

    anna.link.send({ type: 'room', channel, msg: ping('LOBBY2', 'anna') });
    expect(heard).toEqual([ping('LOBBY2', 'anna')]);
    expect(ben.got).toEqual([ping('LOBBY2', 'anna')]);
    expect(anna.got).toEqual([]);
    await vi.waitFor(() => expect(onBroker()).toBe(1));
  });

  it('gives a guest that links later the last room state, not the pings', async () => {
    const { channel, hostLink, linkGuest } = hostOf('LOBBY3');
    setRoomStar('LOBBY3', { role: 'host', manager: hostLink, selfId: 'host' });
    await partyLobbyLink.publish(channel, roomState('LOBBY3', 1));
    await partyLobbyLink.publish(channel, roomState('LOBBY3', 2));
    await partyLobbyLink.publish(channel, ping('LOBBY3', 'host'));
    const anna = await linkGuest('anna');
    expect(anna.got).toEqual([roomState('LOBBY3', 2)]);
  });

  it('passes a broker guest’s message on to the star guests', async () => {
    const { channel, topic, hostLink, heard, linkGuest } = hostOf('LOBBY4');
    setRoomStar('LOBBY4', { role: 'host', manager: hostLink, selfId: 'host' });
    const anna = await linkGuest('anna');

    // Another device publishes on the brokers; the fake broker hands its wire message to all.
    const cleo = new MqttMailboxService<PartyMessage>({
      topicPrefix: 'lgg/party',
      keyFor: () => getRoomKey('LOBBY4'),
    });
    await cleo.publish(channel, ping('LOBBY4', 'cleo'));
    fakeBroker.deliver(topic, fakeBroker.on(topic).at(-1)!.payload);

    await vi.waitFor(() => expect(anna.got).toEqual([ping('LOBBY4', 'cleo')]));
    expect(heard).toEqual([ping('LOBBY4', 'cleo')]);
  });
});
