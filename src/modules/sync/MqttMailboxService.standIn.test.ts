/** Who takes the messages of a channel while a stand-in and screens come and go (#2313). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MqttMailboxService } from './MqttMailboxService';
import { TEST_KEY } from './testing/readableCrypto';
import { A, B, net, type State } from './testing/twoBrokers';

vi.mock('./roomCrypto', async (original) =>
  (await import('./testing/readableCrypto')).withReadableCrypto(original),
);
vi.mock('mqtt', async () => (await import('./testing/twoBrokers')).twoBrokersModule);

const newMailbox = () => {
  const mailbox = new MqttMailboxService<State>({
    topicPrefix: 'lgg/days',
    brokerUrls: [A, B],
    useCompression: false,
    keyFor: () => TEST_KEY,
    retain: () => true,
  });
  mailbox.syncSubscribedChannels([]); // connects
  for (const link of net.opened.slice(-2)) link.setOnline(true);
  return mailbox;
};
const taker = () => {
  const turns: number[] = [];
  return Object.assign((state: State) => void turns.push(state.turn), { turns });
};
/** Delivery is async, but takes no time. */
const settle = () => vi.advanceTimersByTimeAsync(0);

let mailbox: MqttMailboxService<State>;
let send: (turn: number) => Promise<void>;
beforeEach(() => {
  vi.useFakeTimers();
  net.reset();
  mailbox = newMailbox();
  const other = newMailbox();
  send = async (turn) => {
    await other.publish('g', { turn });
    await settle();
  };
});
afterEach(() => vi.useRealTimers());

it('gives the stand-in what the brokers keep and what comes, until its end', async () => {
  await send(1);
  const standIn = taker();
  const end = mailbox.standIn('g', standIn);
  await settle();
  await send(2);
  expect(standIn.turns).toEqual([1, 2]);
  end();
  await send(3);
  expect(standIn.turns).toEqual([1, 2]);
});

it('gives a screen all of it instead, also what the stand-in has taken', async () => {
  await send(1);
  const [standIn, screen] = [taker(), taker()];
  mailbox.standIn('g', standIn);
  await settle();
  const close = mailbox.subscribe('g', screen);
  await settle();
  await send(2);
  expect([standIn.turns, screen.turns]).toEqual([[1], [1, 2]]);
  close();
  await send(3);
  expect([standIn.turns, screen.turns]).toEqual([
    [1, 3],
    [1, 2],
  ]);
});

it('does so for a list of games, which keeps hearing them when the stand-in ends', async () => {
  await send(1);
  const [standIn, list] = [taker(), taker()];
  const end = mailbox.standIn('g', standIn);
  await settle();
  mailbox.subscribeGlobal(list);
  await send(2); // the list has not asked for the game yet
  mailbox.syncSubscribedChannels(['g']);
  await settle();
  end();
  await send(3);
  expect([standIn.turns, list.turns]).toEqual([
    [1, 2],
    [2, 3],
  ]);
});

it('gives a screen that opens later what the stand-in took', async () => {
  await send(1);
  const end = mailbox.standIn('g', taker());
  await settle();
  end();
  const screen = taker();
  mailbox.subscribe('g', screen);
  await settle();
  expect(screen.turns).toEqual([1]);
});

it('leaves a list its game when the screen of that game closes', async () => {
  const [list, screen] = [taker(), taker()];
  mailbox.subscribeGlobal(list);
  mailbox.syncSubscribedChannels(['g']);
  mailbox.subscribe('g', screen)();
  await send(1);
  expect([list.turns, screen.turns]).toEqual([[1], []]);
});

it('lets a list hear a game again that it listed only after it was left', async () => {
  const [list, screen] = [taker(), taker()];
  mailbox.syncSubscribedChannels(['g']); // the games were read when the list was gone
  mailbox.subscribe('g', screen)();
  mailbox.subscribeGlobal(list);
  mailbox.syncSubscribedChannels(['g']);
  await send(1);
  expect([list.turns, screen.turns]).toEqual([[1], []]);
});
