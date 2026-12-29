import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LastStatePublisher, SETTLE_MS, SILENT_MS } from './lastStatePublisher';

const TICK = 250;
let stored: string;
let mailbox: {
  disconnectedSince: number | null;
  publish: ReturnType<typeof vi.fn>;
  leaveMissedTo: (listener: typeof brokerIsBack) => void;
  isSubscribed: () => boolean;
};
let brokerIsBack: (channelId: string, isOut: () => boolean) => void;
let publisher: LastStatePublisher<string>;

beforeEach(() => {
  vi.useFakeTimers();
  stored = 'old copy';
  mailbox = {
    disconnectedSince: null,
    publish: vi.fn(async () => true),
    leaveMissedTo: (listener) => void (brokerIsBack = listener),
    isSubscribed: () => true,
  };
  publisher = new LastStatePublisher<string>({
    mailbox: mailbox as never,
    readStored: async () => stored,
  });
});
afterEach(() => vi.useRealTimers());

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const sent = () => mailbox.publish.mock.calls;

it('publishes nothing by itself', async () => {
  publisher.watch('g');
  publisher.received('g');
  await pass(60_000);
  expect(sent()).toEqual([]);
});

it('publishes what is stored after the kept state was imported, not what was stored before', async () => {
  publisher.watch('g');
  publisher.request('g');
  await pass(TICK);
  stored = 'merged with the newest';
  publisher.received('g');
  await pass(SETTLE_MS - TICK);
  expect(sent()).toEqual([]);
  await pass(TICK);
  expect(sent()).toEqual([['g', 'merged with the newest']]);
});

it('waits for the state of a second broker', async () => {
  publisher.watch('g');
  publisher.request('g');
  publisher.received('g');
  await pass(SETTLE_MS - TICK);
  publisher.received('g');
  await pass(SETTLE_MS - TICK);
  expect(sent()).toEqual([]);
  await pass(TICK);
  expect(sent()).toHaveLength(1);
});

it('publishes after a short wait when the broker keeps nothing', async () => {
  publisher.watch('g');
  publisher.request('g');
  await pass(SILENT_MS - TICK);
  expect(sent()).toEqual([]);
  await pass(TICK);
  expect(sent()).toHaveLength(1);
});

it('publishes at once when caught up, and each request once', async () => {
  publisher.watch('g');
  await pass(SILENT_MS);
  publisher.request('g');
  await pass(0);
  expect(sent()).toHaveLength(1);
  await pass(60_000);
  expect(sent()).toHaveLength(1);
});

it('does not count the time without a broker, also when the connection is lost later', async () => {
  mailbox.disconnectedSince = 1;
  publisher.watch('g');
  publisher.request('g');
  await pass(60_000);
  expect(sent()).toEqual([]);
  mailbox.disconnectedSince = null;
  await pass(SILENT_MS);
  expect(sent()).toHaveLength(1);

  mailbox.disconnectedSince = 1;
  publisher.request('g');
  await pass(60_000);
  expect(sent()).toHaveLength(1);
  mailbox.disconnectedSince = null;
  await pass(SILENT_MS);
  expect(sent()).toHaveLength(2);
});

it('keeps a request for a game that is not on screen until it is', async () => {
  publisher.request('g');
  await pass(60_000);
  expect(sent()).toEqual([]);
  publisher.watch('g')();
  await pass(60_000);
  expect(sent()).toEqual([]);
  publisher.watch('g');
  await pass(SILENT_MS);
  expect(sent()).toHaveLength(1);
});

it('stays caught up until the last of several screens closed the game', async () => {
  const closeGame = publisher.watch('g');
  await pass(SILENT_MS);
  const closeDialog = publisher.watch('g');
  closeDialog();
  closeDialog();
  publisher.request('g');
  await pass(0);
  expect(sent()).toHaveLength(1);
  closeGame();
  publisher.request('g');
  await pass(60_000);
  expect(sent()).toHaveLength(1);
});

it('a game deleted meanwhile is not published', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  publisher = new LastStatePublisher<string>({
    mailbox: mailbox as never,
    readStored: () => Promise.reject(new Error('not found')),
  });
  publisher.watch('g');
  publisher.request('g');
  await pass(SILENT_MS);
  expect(sent()).toEqual([]);
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});

it('runs a task once caught up, only the newest and without publishing', async () => {
  const [older, newest] = [vi.fn(), vi.fn()];
  publisher.watch('g');
  publisher.whenCaughtUp('g', older);
  publisher.whenCaughtUp('g', newest);
  await pass(SILENT_MS - TICK);
  expect(newest).not.toHaveBeenCalled();
  await pass(TICK);
  expect(newest).toHaveBeenCalledTimes(1);
  publisher.whenCaughtUp('g', newest); // caught up already
  expect(newest).toHaveBeenCalledTimes(2);
  expect(older).not.toHaveBeenCalled();
  expect(sent()).toEqual([]);
});

it('catches up again before a broker that is back gets the stored state (#2274)', async () => {
  publisher.watch('g');
  await pass(SILENT_MS);
  brokerIsBack('g', () => true);
  await pass(TICK);
  stored = 'what that broker kept';
  publisher.received('g');
  await pass(SETTLE_MS - TICK);
  expect(sent()).toEqual([]);
  await pass(TICK);
  expect(sent()).toEqual([['g', 'what that broker kept']]);
});

it('ends its own watch for a broker that is back, not the one of a screen', async () => {
  brokerIsBack('g', () => true);
  brokerIsBack('g', () => true);
  await pass(SILENT_MS);
  expect(sent()).toHaveLength(1);
  publisher.request('g'); // not on screen: waits again
  await pass(60_000);
  expect(sent()).toHaveLength(1);

  publisher.watch('g');
  await pass(SILENT_MS);
  expect(sent()).toHaveLength(2);
  brokerIsBack('g', () => true);
  await pass(SILENT_MS);
  publisher.request('g');
  await pass(0);
  expect(sent()).toHaveLength(4);
});
