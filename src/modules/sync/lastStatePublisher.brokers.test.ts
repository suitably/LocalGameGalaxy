/** Games over days with two brokers, one of them out of reach for a while (#2274). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SETTLE_MS, SILENT_MS } from './lastStatePublisher';
import { device, pass } from './testing/daysDevice';
import { net, type Broker } from './testing/twoBrokers';

vi.mock('mqtt', async () => (await import('./testing/twoBrokers')).twoBrokersModule);

let a: Broker;
let b: Broker;

beforeEach(() => {
  vi.useFakeTimers();
  net.reset();
  ({ a, b } = net);
});
afterEach(() => vi.useRealTimers());

/** Anna reaches only A and moves, Ben reaches both and answers. */
async function bensAnswer() {
  const anna = device();
  const ben = device();
  anna.toA.setOnline(true);
  ben.toA.setOnline(true);
  ben.toB.setOnline(true);
  await pass(SILENT_MS);
  await anna.move();
  await pass(0);
  return { anna, ben };
}

it('leaves the newer state of another player on a broker that comes back', async () => {
  const { anna, ben } = await bensAnswer();
  await ben.move();
  await pass(0);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
  anna.toB.setOnline(true);
  expect(b.turn).toBe(2);
  await pass(60_000);
  expect([a.turn, b.turn]).toEqual([2, 2]);
});

it('does so after a sleep in which the answer came, whichever broker is back first', async () => {
  const { anna, ben } = await bensAnswer();
  anna.toA.setOnline(false);
  await ben.move();
  anna.toB.setOnline(true);
  expect(b.turn).toBe(2);
  anna.toA.setOnline(true);
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
});

it('gives the broker an own state nobody has answered, also over an older one there', async () => {
  const anna = device();
  anna.toA.setOnline(true);
  anna.toB.setOnline(true);
  await anna.move();
  anna.toB.setOnline(false);
  await anna.move();
  expect([a.turn, b.turn]).toEqual([2, 1]);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect([a.turn, b.turn]).toEqual([2, 2]);
});

it('gives it the newest state this device knows, also one of another player', async () => {
  const { anna, ben } = await bensAnswer();
  ben.toB.setOnline(false);
  await ben.move();
  expect([a.turn, b.turn]).toEqual([2, null]);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect(b.turn).toBe(2);
});

it('does so from the list of games, as long as the list hears the others', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  anna.list();
  await ben.move();
  await pass(0);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect([a.turn, b.turn]).toEqual([2, 2]);
});

it('waits for the next opening when this device no longer hears the others', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  await ben.move();
  ben.toB.setOnline(false);
  await ben.move();
  anna.toB.setOnline(true);
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([1, 3, 2]);
  anna.open();
  await pass(SETTLE_MS + SILENT_MS);
  expect([anna.turn(), a.turn, b.turn]).toEqual([3, 3, 3]);
});

it('waits as well after the list was left, and hears the answer on the way back', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  anna.list()();
  await ben.move();
  await pass(0);
  ben.close(); // nobody repairs what Anna's device would send
  anna.toB.setOnline(true);
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([1, 2, 2]);
  anna.list();
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
});

it('sends nothing when the list is left before this device is caught up', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  const leave = anna.list();
  anna.toB.setOnline(true);
  await pass(1000);
  leave();
  await ben.move();
  await pass(0);
  ben.close();
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([1, 2, 2]);
  anna.open();
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
});
