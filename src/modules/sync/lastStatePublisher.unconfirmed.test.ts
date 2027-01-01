/** Games over days with two brokers, one of which hangs: it never confirms a move (#2305). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENT_MS } from './lastStatePublisher';
import { device, pass } from './testing/daysDevice';
import { net, type Broker } from './testing/twoBrokers';

vi.mock('./roomCrypto', async (original) =>
  (await import('./testing/readableCrypto')).withReadableCrypto(original),
);
vi.mock('mqtt', async () => (await import('./testing/twoBrokers')).twoBrokersModule);

let a: Broker;
let b: Broker;

beforeEach(() => {
  vi.useFakeTimers();
  net.reset();
  ({ a, b } = net);
});
afterEach(() => vi.useRealTimers());

/** Both reach both brokers; Anna moves while B hangs, then her connection to B ends. */
async function moveWhileBHangs(hangs: Broker['hangs']) {
  const anna = device();
  const ben = device();
  for (const link of [anna.toA, anna.toB, ben.toA, ben.toB]) link.setOnline(true);
  await pass(SILENT_MS);
  b.hangs = hangs;
  const moved = anna.move();
  await pass(0);
  anna.toB.setOnline(false);
  b.hangs = null;
  return { anna, ben, moved };
}

it.each(['message lost', 'answer lost'] as const)(
  'does not repeat a state B never confirmed over the answer to it (%s)',
  async (hangs) => {
    const { anna, ben, moved } = await moveWhileBHangs(hangs);
    await expect(moved).resolves.toBe(true);
    await ben.move();
    ben.close(); // nobody repairs what Anna's device would send
    anna.toB.setOnline(true);
    expect(b.turn).toBe(2);
    await pass(60_000);
    expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
  },
);

it('gives B the unconfirmed state after all when nobody has answered', async () => {
  const { anna } = await moveWhileBHangs('message lost');
  expect([a.turn, b.turn]).toEqual([1, null]);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect([a.turn, b.turn]).toEqual([1, 1]);
});

it('gives B the newest of several unconfirmed states', async () => {
  const { anna } = await moveWhileBHangs(null);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  b.hangs = 'message lost';
  void anna.move();
  void anna.move();
  await pass(0);
  anna.toB.setOnline(false);
  b.hangs = null;
  anna.toB.setOnline(true);
  expect(b.turn).toBe(1);
  await pass(SILENT_MS);
  expect([a.turn, b.turn]).toEqual([3, 3]);
});

/** Anna reaches only B, which hangs while she moves; then her connection ends. */
async function moveWhileTheOnlyOneHangs(hangs: Broker['hangs'] = 'message lost') {
  const anna = device();
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  b.hangs = hangs;
  const moved = anna.move();
  await pass(0);
  anna.toB.setOnline(false);
  b.hangs = null;
  await expect(moved).resolves.toBe(false);
  expect(anna.sent).toEqual([]);
  return anna;
}

it('reports a state no broker confirmed as sent once it is out (the turn push waits)', async () => {
  const anna = await moveWhileTheOnlyOneHangs();
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect([b.turn, anna.sent]).toEqual([1, [1]]);
});

it('does so too when the game was left meanwhile, on every broker that is back', async () => {
  const anna = await moveWhileTheOnlyOneHangs();
  anna.close();
  anna.toA.setOnline(true);
  await pass(SILENT_MS);
  expect([a.turn, anna.sent]).toEqual([1, [1]]);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect([b.turn, anna.sent]).toEqual([1, [1, 1, 1]]); // A gets it again
});

it('sends it as well when the game is left before this device is caught up', async () => {
  const anna = await moveWhileTheOnlyOneHangs();
  anna.toB.setOnline(true);
  await pass(1000);
  expect(b.turn).toBe(null);
  anna.close();
  await pass(SILENT_MS);
  expect([b.turn, anna.sent]).toEqual([1, [1]]);
});

it('takes over the answer instead when the game was closed before the broker is back', async () => {
  const anna = await moveWhileTheOnlyOneHangs('answer lost');
  anna.close();
  const ben = device();
  ben.toB.setOnline(true);
  await pass(0);
  await ben.move();
  ben.close(); // nobody repairs what Anna's device would send
  expect(b.turn).toBe(2);
  anna.toB.setOnline(true);
  expect(b.turn).toBe(2);
  await pass(60_000);
  expect([anna.turn(), b.turn]).toEqual([2, 2]);
});

it('sends the answer it heard, not the unconfirmed state, when the game is left then', async () => {
  const anna = await moveWhileTheOnlyOneHangs('answer lost');
  const ben = device();
  ben.toB.setOnline(true);
  await pass(0);
  await ben.move();
  ben.close(); // nobody repairs what Anna's device would send
  expect(b.turn).toBe(2);
  anna.toB.setOnline(true);
  await pass(500);
  anna.close();
  await pass(60_000);
  expect([anna.turn(), b.turn]).toEqual([2, 2]);
});
