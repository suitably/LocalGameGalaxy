/** A device with a game over days on two brokers, for tests that mock `roomCrypto` with `readableCrypto.ts` [ID: MODULES-SYNC-DAYS-DEVICE] */
import { vi } from 'vitest';
import { storage } from '../../../lib/storage';
import { LastStatePublisher } from '../lastStatePublisher';
import { MqttMailboxService } from '../MqttMailboxService';
import { TEST_KEY } from './readableCrypto';
import { A, B, net, type State } from './twoBrokers';

/** Lets time pass; needs fake timers. */
export const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** A device that stores the newest state it knows, wired like the games. */
export function device(turn = 0) {
  storage.clear();
  const mailbox = new MqttMailboxService<State>({
    topicPrefix: 'lgg/days',
    brokerUrls: [A, B],
    useCompression: false,
    keyFor: () => TEST_KEY,
    retain: () => true,
  });
  const publisher = new LastStatePublisher<State>({
    mailbox,
    readStored: async () => ({ turn }),
    importReceived: async (_id, state) => void (turn = Math.max(turn, state.turn)),
  });
  const take = (state: State) => {
    const ahead = turn > state.turn;
    turn = Math.max(turn, state.turn);
    publisher.received('g');
    if (ahead) publisher.request('g');
  };
  const listen = () => mailbox.subscribe('g', take);
  /** Shows the list of games, which hears every game in it; returns the way out of the app. */
  const list = () => {
    const end = mailbox.subscribeGlobal(take);
    mailbox.syncSubscribedChannels(['g']);
    return end;
  };
  /** Shows the game; returns the way back to the list. */
  const open = () => {
    const ends = [listen(), publisher.watch('g')];
    return () => ends.forEach((end) => end());
  };
  const move = () => mailbox.publish('g', { turn: ++turn });
  const close = open();
  const sent: number[] = [];
  mailbox.onSent((_id, state) => void sent.push(state.turn));
  const [toA, toB] = net.opened.slice(-2);
  return { toA, toB, move, open, close, list, sent, turn: () => turn };
}
