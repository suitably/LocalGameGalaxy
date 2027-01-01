// @vitest-environment happy-dom
/** #2166: the push for the next player follows the state, however late that goes out. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_PREFIXES } from '../../lib/storage';
import { MqttMailboxService } from './MqttMailboxService';
import { KEEP_WAITING_MS } from './offlineOutbox';
import { PendingTurnPushes } from './pendingTurnPushes';
import { fakeBroker } from './testing/fakeMqttBroker';
import { TEST_KEY } from './testing/readableCrypto';

vi.mock('./roomCrypto', async (original) =>
  (await import('./testing/readableCrypto')).withReadableCrypto(original),
);
vi.mock('mqtt', async () => (await import('./testing/fakeMqttBroker')).fakeMqttModule);

interface State {
  turn: number;
}
const GAME = 'game-1';
let key: string | null;
let mailbox: MqttMailboxService<State>;
let stored: State;
let request: ReturnType<typeof vi.fn<(gameId: string) => void>>;
let send: ReturnType<typeof vi.fn<(state: State, push: string) => Promise<boolean>>>;

/** The app after a start: what is noted is on the device, everything else is new. */
function startApp() {
  mailbox = new MqttMailboxService<State>({
    topicPrefix: 'test',
    keyFor: () => key,
    retain: () => true,
  });
  request = vi.fn((gameId) => void mailbox.publish(gameId, stored));
  return new PendingTurnPushes<State, string>({
    mailbox,
    publisher: { request, whenCaughtUp: (_gameId, task) => task() },
    readStored: async () => stored,
    moveOf: ({ turn }) => String(turn),
    send,
  });
}
const settle = () => vi.advanceTimersByTimeAsync(0);
function move(pushes: PendingTurnPushes<State, string>, turn: number, push: string | null) {
  stored = { turn };
  pushes.noteMove(GAME, stored, push);
  return mailbox.publish(GAME, stored);
}

beforeEach(() => {
  vi.useFakeTimers();
  key = TEST_KEY;
  storage.clear();
  fakeBroker.reset();
  fakeBroker.clients = [];
  send = vi.fn(async () => true);
});
afterEach(() => vi.useRealTimers());

it('sends the push once the state is out, and only once', async () => {
  const pushes = startApp();
  await move(pushes, 2, 'Ben');
  await settle();
  expect(send.mock.calls).toEqual([[{ turn: 2 }, 'Ben']]);
  await mailbox.publish(GAME, stored);
  await pushes.resume(GAME);
  await settle();
  expect(send).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
});

it('waits for the state when the outage outlasts the mailbox', async () => {
  const pushes = startApp();
  mailbox.subscribe(GAME, () => undefined);
  fakeBroker.setOnline(false);
  const published = move(pushes, 2, 'Ben');
  await vi.advanceTimersByTimeAsync(KEEP_WAITING_MS + 60_000);
  expect(await published).toBe(false);
  expect(send).not.toHaveBeenCalled();
  fakeBroker.setOnline(true);
  await settle();
  expect(send.mock.calls).toEqual([[{ turn: 2 }, 'Ben']]);
});

it('tries again after a failed push, also after a restart', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  send.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('offline'));
  const pushes = startApp();
  await move(pushes, 2, 'Ben');
  await settle();
  const end = pushes.watch(GAME);
  await settle();
  expect(send).toHaveBeenCalledTimes(2);
  // The broker has the state already, and maybe a newer one by now.
  expect(request).not.toHaveBeenCalled();
  end();

  const again = startApp();
  expect(again.has(GAME)).toBe(true);
  again.watch(GAME)();
  await settle();
  expect(send).toHaveBeenCalledTimes(3);
  expect(request).not.toHaveBeenCalled();
  expect(again.has(GAME)).toBe(false);
});

it('drops a failed push when a newer move arrives before this device is caught up', async () => {
  send.mockResolvedValueOnce(false);
  const pushes = startApp();
  await move(pushes, 2, 'Ben');
  await settle();
  const catchUp = pushes.resume(GAME);
  stored = { turn: 3 }; // read again after the catch-up
  await catchUp;
  await settle();
  expect(send).toHaveBeenCalledTimes(1);
  await pushes.resume(GAME);
  expect(pushes.has(GAME)).toBe(false);
});

it('a push that hangs does not hold up the next one', async () => {
  let answer = (_done: boolean) => {};
  send.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  const pushes = startApp();
  await move(pushes, 2, 'Ben');
  await settle();
  await move(pushes, 4, 'Cleo');
  await settle();
  expect(send.mock.lastCall).toEqual([{ turn: 4 }, 'Cleo']);
  expect(pushes.has(GAME)).toBe(false);
  pushes.noteMove(GAME, { turn: 6 }, 'Ben');
  answer(true); // the old push is no longer the noted one
  await settle();
  expect(pushes.has(GAME)).toBe(true);
});

it('only the newest move counts', async () => {
  const pushes = startApp();
  pushes.noteMove(GAME, { turn: 2 }, 'Ben');
  pushes.noteMove(GAME, { turn: 3 }, 'Cleo');
  await mailbox.publish(GAME, { turn: 2 }); // an older state is late
  await settle();
  expect(send).not.toHaveBeenCalled();
  await mailbox.publish(GAME, { turn: 3 });
  await settle();
  expect(send.mock.calls).toEqual([[{ turn: 3 }, 'Cleo']]);
});

it('a change within the turn keeps the push, a move nobody is told about ends it', () => {
  const pushes = startApp();
  pushes.noteMove(GAME, { turn: 2 }, 'Ben');
  pushes.noteMove(GAME, { turn: 2 }, null);
  expect(pushes.has(GAME)).toBe(true);
  pushes.noteMove(GAME, { turn: 3 }, null);
  expect(pushes.has(GAME)).toBe(false);
});

it('forgets the push when the game has moved on meanwhile', async () => {
  const pushes = startApp();
  pushes.noteMove(GAME, { turn: 2 }, 'Ben');
  stored = { turn: 3 };
  await pushes.resume(GAME);
  expect(pushes.has(GAME)).toBe(false);
  expect(request).not.toHaveBeenCalled();
});

it('ignores a broken stored entry', async () => {
  const pushes = startApp();
  storage.set(`${STORAGE_PREFIXES.PENDING_TURN_PUSH}${GAME}`, '{"move":3}');
  expect(pushes.has(GAME)).toBe(false);
  await mailbox.publish(GAME, { turn: 3 });
  await settle();
  expect(send).not.toHaveBeenCalled();
});

it('waits without trying on while the game has no key, and follows the state once it has one', async () => {
  key = null;
  const pushes = startApp();
  expect(await move(pushes, 2, 'Ben')).toBe(false);
  await pushes.resume(GAME);
  await vi.advanceTimersByTimeAsync(KEEP_WAITING_MS + 60_000);
  expect(request).toHaveBeenCalledTimes(1);
  expect(fakeBroker.published).toEqual([]);
  expect(send).not.toHaveBeenCalled();
  key = TEST_KEY;
  await mailbox.publish(GAME, stored); // as sharing the game does
  await settle();
  expect(send.mock.calls).toEqual([[{ turn: 2 }, 'Ben']]);
});
