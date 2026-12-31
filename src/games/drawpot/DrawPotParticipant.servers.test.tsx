// @vitest-environment happy-dom
/**
 * The same pot id on two servers is two pots (#2337): whoever knows a pot's id can send a link to
 * it with another `?server=`, which must not touch what this device stored for the real pot.
 */
import { expect, it, vi } from 'vitest';
import { getDeviceId } from '../../lib/deviceIdentity';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { loadHistory } from './logic/localStore';
import {
  COMPANION,
  createPot,
  drawButton,
  drawnBefore,
  draws,
  listed,
  openPage,
  tapDraw,
  freshWorldPerTest,
  world,
} from './testing/participantPage';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
freshWorldPerTest();

const SERVERS: [string, string | undefined, string | undefined][] = [
  ['the cloud', undefined, COMPANION],
  ['a companion server', COMPANION, undefined],
];
const DAY = 86_400_000;
/** Long after every pot of the test has expired. */
const expirePots = () => (world.now += 100 * DAY);

it.each(SERVERS)('keeps the result of %s when the other server has no draws', async (_, a, b) => {
  createPot('potOne', {}, a);
  createPot('potOne', {}, b);
  await openPage('potOne', a);
  await tapDraw();
  const stored = loadHistory();

  await openPage('potOne', b);
  expect(listed()).toEqual([]);
  expect(document.body.textContent).not.toContain('drawpot.participant.reset');
  expect(loadHistory()).toEqual(stored);

  expirePots();
  await openPage('potOne', a);
  expect(listed()).toEqual([draws('potOne', a)[0].label]);
});

it.each(SERVERS)('finds both results again, drawn first on %s', async (_, a, b) => {
  createPot('potOne', {}, a);
  createPot('potOne', {}, b);
  for (const server of [a, b]) {
    await openPage('potOne', server);
    await tapDraw();
  }
  const both = [b, a].map((server) => [server, draws('potOne', server)]);
  expirePots();
  for (const server of [a, b]) {
    await openPage('potOne', server);
    expect(listed()).toEqual([draws('potOne', server)[0].label]);
  }
  expect(loadHistory().map((h) => [h.server, h.draws])).toEqual(both);
});

it('shows no stored draws of the real pot when the other server does not know the id', async () => {
  createPot('potOne');
  await openPage('potOne');
  await tapDraw();
  await openPage('potOne', COMPANION);

  expect(document.body.textContent).toContain('drawpot.errors.not_found');
  expect(listed()).toEqual([]);
});

it('a link without a server goes to the cloud, whatever another server got stored', async () => {
  createPot('potOne', {}, COMPANION);
  createPot('potOne');
  await openPage('potOne', COMPANION);
  await tapDraw();
  world.asked = [];
  await openPage('potOne');

  expect(new Set(world.asked.map((a) => a.server))).toEqual(new Set(['cloud']));
  expect(drawButton()).toBeDefined();
});

it('a draw with the device id still counts after a link to another server', async () => {
  world.now = Date.UTC(2026, 11, 29); // a pot that only its stored draws tie to the device id
  createPot('potOne');
  createPot('potOne', {}, COMPANION);
  drawnBefore('potOne', true);
  await openPage('potOne', COMPANION);
  await openPage('potOne');

  expect(listed()).toEqual([draws('potOne')[0].label]);
  expect(drawButton()).toBeUndefined();
});

it.each(SERVERS)('opens an entry an earlier version stored for %s', async (_, a, b) => {
  const draw = { at: 5, entryId: '0', label: 'A', participantId: getDeviceId() };
  const entry = { potId: 'potOne', title: 'Pot', mode: 'pot', draws: [draw], lastSeen: 5 };
  storage.set(
    STORAGE_KEYS.DRAWPOT_HISTORY,
    JSON.stringify([a ? { ...entry, server: a } : entry, { ...entry, potId: 'potTwo' }]),
  );
  await openPage('potOne', a);
  expect(listed()).toEqual(['A']);
  await openPage('potOne', b);
  expect(listed()).toEqual([]);
  expect(loadHistory()).toHaveLength(2);
});
