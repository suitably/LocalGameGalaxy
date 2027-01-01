/** The host's action: who gets the button, and a joined share is not ended unasked. */
// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { PartyPlayer } from '../../../modules/party';
import { PartyLibraryOfferButtons } from './PartyLibraryOfferButtons';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: Record<string, string>) =>
      [key.replace(/^.*\./, ''), ...Object.values(o ?? {})].join(' '),
  }),
}));

const offer = vi.hoisted(() => vi.fn());
vi.mock('../../../modules/party', () => ({
  useLibraryOffer: () => ({ offer, canSealFor: (id: string) => id !== 'nokey' }),
}));

const show = mountForTests();
const guest = (id: string, name: string, hostLibrary?: true) =>
  ({ id, name, hostJoin: 'join', hostLibrary }) as PartyPlayer;
const buttons = () => [...document.querySelectorAll('button')];
const press = (label: string) =>
  act(async () =>
    buttons()
      .find((b) => b.textContent === label)!
      .click(),
  );

beforeEach(() => {
  offer.mockReset();
  storage.set(STORAGE_KEYS.LIBRARY_SHARE_NOTE_SEEN, '1');
});

it('offers only to a guest with a library and a key, and says why not', async () => {
  await show(
    <PartyLibraryOfferButtons
      roomId="R"
      guests={[guest('a', 'Ada', true), guest('b', 'Ben'), guest('nokey', 'Cleo', true)]}
    />,
  );
  expect(buttons().map((b) => b.textContent)).toEqual(['share Ada']);
  expect(document.body.textContent).toContain('noLibrary Ben');
  expect(document.body.textContent).toContain('noKey Cleo');
});

it('asks before ending a share a device has joined, with keeping it focused', async () => {
  offer.mockResolvedValueOnce({ joined: 'Laptop' });
  await show(<PartyLibraryOfferButtons roomId="R" guests={[guest('a', 'Ada', true)]} />);
  await press('share Ada');
  expect(document.body.textContent).toContain('endTitle Laptop');
  expect(document.activeElement?.textContent).toBe('endKeep');
  expect(offer).toHaveBeenCalledTimes(1);
  await press('endConfirm');
  expect(offer).toHaveBeenLastCalledWith('a', true);
});
