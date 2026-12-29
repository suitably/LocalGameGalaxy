// @vitest-environment happy-dom
/** A broker is back while no screen shows the game over days (#2313). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until } from '../../../modules/sync/testing/testPhones';
import type { GameSnapshot } from './types';

vi.mock('../../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const loadApp = async () => ({
  ...(await import('./engine')),
  ...(await import('./guessArtMailbox')),
  ...(await import('../../../modules/sync/roomKeys')),
});

let phones: TestPhones;
let created: GameSnapshot;
let gameId: string;

const openPhone = async (phone: string) => {
  const app = await phones.open(phone, loadApp);
  app.setRoomKey(gameId, 'A'.repeat(43), 'local');
  return app;
};

/** The broker keeps Ben's answer; Anna's phone still has the state before it. */
beforeEach(async () => {
  phones = new TestPhones();
  const { LocalGameEngine } = await phones.open('anna', loadApp);
  const { id } = await LocalGameEngine.createGame({ players: ['Anna', 'Ben'], language: 'en' });
  gameId = id;
  created = await LocalGameEngine.getGameSnapshot(id);
  const ben = await openPhone('ben');
  await ben.LocalGameEngine.importSnapshot(created);
  const picked = await ben.LocalGameEngine.selectWord(id, { word: 'Dog', languageCode: 'en' });
  await ben.guessArtMailbox.publish(id, picked);
});
afterEach(() => {
  phones.close();
  fakeBroker.live = false;
});

it('takes over what the broker keeps and publishes that', async () => {
  const anna = await openPhone('anna');
  anna.guessArtMailbox.syncSubscribedChannels([]); // connects
  const before = fakeBroker.published.length;
  await fakeBroker.breakDuring(() => anna.guessArtMailbox.publish(gameId, created));
  await until(() => fakeBroker.published.length > before);
  expect((await anna.LocalGameEngine.getGameSnapshot(gameId)).game.status).toBe('drawing');
  const looker = await openPhone('looker');
  const kept = await new Promise<GameSnapshot>((done) =>
    looker.guessArtMailbox.subscribe(gameId, done),
  );
  expect(kept.game.status).toBe('drawing');
});

it('does not bring back a game deleted here', async () => {
  const anna = await openPhone('anna');
  anna.guessArtMailbox.syncSubscribedChannels([]); // connects
  await anna.LocalGameEngine.deleteGame(gameId);
  await fakeBroker.breakDuring(() => anna.guessArtMailbox.publish(gameId, created));
  expect(fakeBroker.isSubscribed(`lgg/ga/${gameId}`)).toBe(true);
  await fakeBroker.idle();
  expect(await anna.LocalGameEngine.listGames()).toEqual([]);
});
