/** #1330: a sealed game after an outage in which a guest missed the host's last views. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MqttMailboxService } from '../../sync';
import { decompressText } from '../../sync/mailboxEnvelope';
import { fakeBroker } from '../../sync/testing/fakeMqttBroker';
import { readEnvelope, TEST_KEY } from '../../sync/testing/readableCrypto';
import { bindTransportToRoom, createBroadcastMqttTransport } from '../roomTransport';
import { createStarAwareTransport } from '../roomStar';
import { SealedRoomPeer, type SealedGame } from './sealedRoomPeer';

vi.mock('../../sync/roomCrypto', async (original) =>
  (await import('../../sync/testing/readableCrypto')).withReadableCrypto(original),
);
vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const GAME: SealedGame<number, 'MOVE', { moves: number; players: [] }> = {
  reducer: (moves) => moves + 1,
  allows: () => true,
  playerIds: () => [],
  viewFor: (moves) => ({ moves, players: [] }),
};

/** One device with its own connection, on the transport the app uses. */
async function device(playerId: string, isHost: boolean) {
  const mailbox = new MqttMailboxService<unknown>({
    topicPrefix: 'lgg/room',
    keyFor: () => TEST_KEY,
  });
  const usual = bindTransportToRoom(createBroadcastMqttTransport(mailbox), 'ROOM');
  const transport = createStarAwareTransport(`ROOM-${playerId}`, usual, usual);
  const options = { transport, channel: 'c', playerId, isHost, initialState: 0 };
  const peer = new SealedRoomPeer(GAME, { ...options, onChange: () => {}, keyPair: undefined });
  peer.start();
  const internet = fakeBroker.clients.at(-1)!;
  await vi.waitFor(() => expect(mailbox.disconnectedSince).toBeNull());
  return { peer, internet };
}
const hellos = () =>
  fakeBroker
    .on('lgg/room/c')
    .filter(({ payload }) => decompressText(readEnvelope(payload)).includes('"hello"')).length;
const pause = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('a sealed game after an outage (#1330)', () => {
  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', undefined);
    fakeBroker.reset();
    fakeBroker.clients = [];
    fakeBroker.live = true;
    fakeBroker.latencyMs = 0;
  });
  afterEach(() => {
    fakeBroker.live = false;
    vi.unstubAllGlobals();
  });

  it('shows a guest the move it missed without another one, and asks once', async () => {
    const host = await device('h', true);
    const guest = await device('g', false);
    await vi.waitFor(() => expect(guest.peer.current?.moves).toBe(0));
    guest.internet.setOnline(false);
    host.peer.dispatch('MOVE');
    await pause();
    expect(guest.peer.current?.moves).toBe(0);
    const before = hellos();
    guest.internet.setOnline(true);
    await vi.waitFor(() => expect(guest.peer.current?.moves).toBe(1));
    await pause();
    expect(hellos() - before).toBe(1);
  });

  it('shows it also when the host is back after the guest', async () => {
    const host = await device('h', true);
    const guest = await device('g', false);
    await vi.waitFor(() => expect(guest.peer.current?.moves).toBe(0));
    guest.internet.setOnline(false);
    host.peer.dispatch('MOVE');
    await pause();
    host.internet.setOnline(false);
    guest.internet.setOnline(true);
    await pause();
    expect(guest.peer.current?.moves).toBe(0);
    host.internet.setOnline(true);
    await vi.waitFor(() => expect(guest.peer.current?.moves).toBe(1));
  });

  it('no longer asks after the game was left', async () => {
    await device('h', true);
    const guest = await device('g', false);
    await vi.waitFor(() => expect(guest.peer.isSynced).toBe(true));
    guest.peer.stop();
    const before = hellos();
    guest.internet.setOnline(false);
    guest.internet.setOnline(true);
    await pause();
    expect(hellos()).toBe(before);
  });
});
