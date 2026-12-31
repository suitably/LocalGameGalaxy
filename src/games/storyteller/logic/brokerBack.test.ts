// @vitest-environment happy-dom
/** The Draw & Guess check of #2313 for stories: a broker is back while the story is closed. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBroker } from '../../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until } from '../../../modules/sync/testing/testPhones';
import type { StoryGameSnapshot } from '../types';

vi.mock('../../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const loadApp = async () => ({
  ...(await import('./engine')),
  ...(await import('./mailboxService')),
  ...(await import('./repository')),
  ...(await import('../../../modules/sync/roomKeys')),
});
type App = Awaited<ReturnType<typeof loadApp>>;

let phones: TestPhones;
let anna: App;
let old: StoryGameSnapshot;
const publish = (app: App, snapshot: StoryGameSnapshot) =>
  app.storytellerMailboxService.publish(old.game.id, { type: 'STORY_SYNC', snapshot });

beforeEach(async () => {
  phones = new TestPhones();
  const first = await phones.open('anna', loadApp);
  const names = { players: ['Anna', 'Ben'], language: 'en' as const };
  old = { game: await first.LocalStoryEngine.createGame(names), entries: [] };
  const ben = await phones.open('ben', loadApp);
  ben.setRoomKey(old.game.id, 'A'.repeat(43), 'local');
  await ben.LocalStoryEngine.importSnapshot(old);
  await publish(ben, await ben.LocalStoryEngine.submitTurn(old.game.id, { text: 'Once' }));
  anna = await phones.open('anna', loadApp);
  anna.setRoomKey(old.game.id, 'A'.repeat(43), 'local');
  anna.storytellerMailboxService.syncSubscribedChannels([]); // connects
});
afterEach(() => {
  phones.close();
  fakeBroker.live = false;
});

it('takes over the newer story of the broker, then answers', async () => {
  const before = fakeBroker.published.length;
  await fakeBroker.breakDuring(() => publish(anna, old));
  await until(() => fakeBroker.published.length > before);
  const { game, entries } = await anna.LocalStoryEngine.getGameSnapshot(old.game.id);
  expect([game.turnNumber, entries.map((e) => e.text)]).toEqual([2, ['Once']]);
});

it('does not bring back a story deleted here', async () => {
  await anna.deleteStoryGame(old.game.id);
  await fakeBroker.breakDuring(() => publish(anna, old));
  expect(fakeBroker.isSubscribed(`lgg/storyteller/v1/${old.game.id}`)).toBe(true);
  await fakeBroker.idle();
  expect(await anna.LocalStoryEngine.listGames()).toEqual([]);
});
