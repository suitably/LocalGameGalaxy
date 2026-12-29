// @vitest-environment happy-dom
/**
 * The device id, which players of other games know, is named to a pot only where an earlier draw
 * of this device is possible (#2234): its stored draws, or a hosted pot from before the change.
 */
import { expect, it, vi } from 'vitest';
import { getDeviceId } from '../../lib/deviceIdentity';
import { storage } from '../../lib/storage';
import {
  askedWithDeviceId,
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

/** Creation of a pot that only an app from before #2216 draws from with the device id. */
const AFTER_CHANGE = Date.UTC(2026, 11, 29);

it('asks an old pot with the device id only once when it never drew here', async () => {
  createPot('potOne');
  const deviceId = getDeviceId();
  await openPage('potOne');
  await openPage('potOne');
  expect(world.asked.map((a) => a.participantId === deviceId)).toEqual([false, true, false]);
});

it('a draw planted under the device id in a new pot is not taken for the own one', async () => {
  world.now = AFTER_CHANGE;
  createPot('potOne', { maxDrawsPerParticipant: 2 });
  drawnBefore('potOne', false); // by somebody who knows the device id
  await openPage('potOne');
  expect(listed()).toEqual([]);
  await tapDraw();

  expect(draws('potOne')).toHaveLength(2);
  expect(draws('potOne')[1].participantId).not.toBe(getDeviceId());
  expect(askedWithDeviceId()).toEqual([]);
});

it('another server does not get the device id, whatever age it claims for the pot', async () => {
  createPot('potOne', {}, COMPANION);
  getDeviceId();
  await openPage('potOne', COMPANION);
  await tapDraw();

  expect(draws('potOne', COMPANION)).toHaveLength(1);
  expect(askedWithDeviceId()).toEqual([]);
});

it.each([
  ['a new pot', undefined],
  ['a pot on another server', COMPANION],
])('stored draws of an app updated later keep counting in %s', async (_, server) => {
  world.now = AFTER_CHANGE;
  createPot('potOne', {}, server);
  drawnBefore('potOne', true, server);
  for (let visit = 0; visit < 2; visit++) {
    await openPage('potOne', server);
    expect(listed()).toEqual([draws('potOne', server)[0].label]);
    expect(drawButton()).toBeUndefined();
  }
});

it('draws stored for a pot do not count for the same pot id on another server', async () => {
  world.now = AFTER_CHANGE;
  createPot('potOne');
  createPot('potOne', {}, COMPANION);
  drawnBefore('potOne', true);
  await openPage('potOne', COMPANION);
  await tapDraw();

  expect(draws('potOne', COMPANION)).toHaveLength(1);
  expect(askedWithDeviceId()).toEqual([]);
});

it('a new pot keeps the draw when the storage is too full for an own id', async () => {
  world.now = AFTER_CHANGE;
  createPot('potOne');
  getDeviceId();
  vi.spyOn(storage, 'setJson').mockReturnValue(false);
  await openPage('potOne');
  await tapDraw();
  await openPage('potOne');

  expect(listed()).toEqual([draws('potOne')[0].label]);
  expect(drawButton()).toBeUndefined();
});
