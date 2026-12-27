/** #2194: a roll somebody recorded at the public broker does not use up a throw later on. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '../../../lib/storage';
import { RoomStatePeer, type RoomTransport } from '../../../modules/room-game';
import { generateRoomKey, MqttMailboxService } from '../../../modules/sync';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import {
  INITIAL_KNIFFEL_ROOM,
  kniffelRoomAllows,
  kniffelRoomReducer,
  type KniffelRoomAction,
  type KniffelRoomState,
} from './kniffelRoom';

vi.mock(
  'mqtt',
  async () => (await import('../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);

const CHANNEL = 'kniffel_R1';
const TOPIC = `lgg/room/${CHANNEL}`;
const key = generateRoomKey();

type Peer = RoomStatePeer<KniffelRoomState, KniffelRoomAction>;

function join(playerId: string, isHost: boolean, resumed?: Peer): Peer {
  const mailbox = new MqttMailboxService<unknown>({ topicPrefix: 'lgg/room', keyFor: () => key });
  const transport: RoomTransport = {
    publish: (channel, msg) => void mailbox.publish(channel, msg),
    subscribe: (channel, fn) => mailbox.subscribe(channel, fn),
  };
  const peer: Peer = new RoomStatePeer({
    transport,
    channel: CHANNEL,
    playerId,
    isHost,
    reducer: kniffelRoomReducer,
    authorize: kniffelRoomAllows,
    initialState: INITIAL_KNIFFEL_ROOM,
    initialHost: resumed?.current,
    onChange: () => undefined,
  });
  peer.start();
  return peer;
}

describe('kniffel in a room on a public broker', () => {
  let host: Peer;
  let guest: Peer;
  let roll: string;

  const reached = (check: () => boolean) => vi.waitFor(() => expect(check()).toBe(true));
  const guestDoes = async (action: KniffelRoomAction) => {
    const { rev } = host.current;
    guest.dispatch(action);
    await reached(() => host.current.rev > rev && guest.current.rev === host.current.rev);
  };
  /** Sends the recorded bytes and waits until every device has handled them. */
  const repeatRoll = async () => {
    for (const client of fakeBroker.clients)
      client.receive({ topic: TOPIC, payload: roll, retain: false });
    await fakeBroker.idle();
  };

  beforeEach(async () => {
    storage.clear();
    fakeBroker.reset();
    fakeBroker.clients = [];
    fakeBroker.live = true;
    fakeBroker.latencyMs = 0;
    host = join('a', true);
    guest = join('b', false);
    const players = ['a', 'b'].map((id) => ({ id, name: id }));
    host.dispatch({ type: 'START', hostId: 'a', players });
    host.dispatch({ type: 'ROLL', dice: [2, 2, 2, 2, 3] });
    host.dispatch({ type: 'SCORE', category: 'ones', score: 0 });
    await reached(() => guest.current.state.activePlayerIndex === 1);

    // The first turn of the guest; a stranger records its roll.
    const from = fakeBroker.on(TOPIC).length;
    await guestDoes({ type: 'ROLL', dice: [1, 1, 2, 3, 5] });
    roll = fakeBroker.on(TOPIC)[from].payload;
    await guestDoes({ type: 'SCORE', category: 'ones', score: 2 });
    host.dispatch({ type: 'ROLL', dice: [2, 2, 2, 2, 3] });
    host.dispatch({ type: 'SCORE', category: 'twos', score: 8 });
    await reached(() => guest.current.state.activePlayerIndex === 1);
  });

  it('keeps the throw of the guest after 65 other messages', async () => {
    const before = fakeBroker.on(TOPIC).length;
    // No such die: the host reads these and changes nothing.
    for (let i = 0; i < 65; i++) guest.dispatch({ type: 'HOLD', index: 100 + i });
    await reached(() => fakeBroker.on(TOPIC).length === before + 65);
    await fakeBroker.idle();
    await repeatRoll();
    expect(host.current.state.rollCount).toBe(0);
  });

  it('keeps the throw of the guest after the host page was reloaded', async () => {
    host.stop();
    host = join('a', true, host);
    await fakeBroker.idle();
    await repeatRoll();
    expect(host.current.state.rollCount).toBe(0);
    await guestDoes({ type: 'ROLL', dice: [4, 4, 4, 4, 4] });
    expect(host.current.state.dice).toEqual([4, 4, 4, 4, 4]);
  });
});
