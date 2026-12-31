// @vitest-environment happy-dom
/**
 * Which id a draw pot gets to know (#2216): one that only this pot's server ever sees, unless the
 * device drew here before with its device id. When that one is named: `.deviceId.test.tsx`.
 */
import { expect, it, vi } from 'vitest';
import { getDeviceId } from '../../lib/deviceIdentity';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { removeHistory } from './logic/localStore';
import {
  closePage,
  COMPANION,
  createPot,
  drawButton,
  drawnBefore,
  draws,
  keyOf,
  listed,
  openPage,
  run,
  tapDraw,
  freshWorldPerTest,
  world,
} from './testing/participantPage';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
freshWorldPerTest();

it('the device id other players know does not open the draws', async () => {
  createPot('potOne');
  const deviceId = getDeviceId();
  await openPage('potOne');
  await tapDraw();

  expect(draws('potOne')).toHaveLength(1);
  const view = run(keyOf('potOne'), { op: 'view', participantId: deviceId }).body;
  expect(view).toMatchObject({ myDraws: [] });
});

it('keeps the id of a pot and uses another one for every pot', async () => {
  createPot('potOne', { maxDrawsPerParticipant: 2 });
  createPot('potTwo');
  await openPage('potOne');
  await tapDraw();
  await openPage('potTwo');
  await tapDraw();
  await openPage('potOne');
  expect(listed()).toHaveLength(1);
  await tapDraw();

  const [first, second] = draws('potOne').map((d) => d.participantId);
  expect(second).toBe(first);
  expect(draws('potTwo')[0].participantId).not.toBe(first);
});

it('a device without a device id neither creates nor sends one', async () => {
  createPot('potOne');
  await openPage('potOne');
  await tapDraw();

  expect(storage.get(STORAGE_KEYS.DEVICE_ID)).toBe('');
  expect(world.asked[0].participantId).toBe('');
  expect(new Set(world.asked.slice(1).map((a) => a.participantId)).size).toBe(1);
});

it('a pot of the same name on another server does not learn the id', async () => {
  createPot('potOne');
  createPot('potOne', {}, COMPANION);
  await openPage('potOne');
  await tapDraw();
  world.asked = [];
  await openPage('potOne', COMPANION);

  await openPage('potOne', COMPANION);

  expect(world.asked.map((a) => a.server)).toEqual([COMPANION, COMPANION]);
  expect(world.asked.map((a) => a.participantId)).not.toContain(draws('potOne')[0].participantId);
});

it.each([
  ['with its stored draws', true],
  ['without local history', false],
])('who drew before keeps the result and gets no second draw, %s', async (_, remembered) => {
  createPot('potOne');
  drawnBefore('potOne', remembered);
  for (let visit = 0; visit < 2; visit++) {
    await openPage('potOne');
    expect(listed()).toEqual([draws('potOne')[0].label]);
    expect(drawButton()).toBeUndefined();
  }
  expect(draws('potOne')).toHaveLength(1);
});

it('counts earlier draws towards a limit of several draws', async () => {
  createPot('potOne', { maxDrawsPerParticipant: 2 });
  drawnBefore('potOne', true);
  await openPage('potOne');
  await tapDraw();

  expect(listed()).toHaveLength(1); // the new draw is on show, the earlier one in the list
  expect(drawButton()).toBeUndefined();
  expect(new Set(draws('potOne').map((d) => d.participantId)).size).toBe(1);
});

it('gives up the device id once the host has reset the pot', async () => {
  createPot('potOne');
  drawnBefore('potOne', true);
  run(keyOf('potOne'), { op: 'admin-action', adminKeyHash: 'hash', action: 'reset' });
  await openPage('potOne');
  expect(document.body.textContent).toContain('drawpot.participant.resetDrawAgain');
  await tapDraw();

  expect(draws('potOne')).toHaveLength(1);
  expect(draws('potOne')[0].participantId).not.toBe(getDeviceId());
});

it('finds a draw again whose answer was lost when the page closed', async () => {
  createPot('potOne');
  await openPage('potOne');
  world.loseNextAnswer = true;
  await tapDraw();
  await openPage('potOne');

  expect(listed()).toEqual([draws('potOne')[0].label]);
  expect(drawButton()).toBeUndefined();
});

it('removing the pot from the own list does not allow a second draw', async () => {
  createPot('potOne');
  await openPage('potOne');
  await tapDraw();
  closePage();
  removeHistory('potOne', undefined);
  await openPage('potOne');

  expect(listed()).toEqual([draws('potOne')[0].label]);
  expect(drawButton()).toBeUndefined();
});
