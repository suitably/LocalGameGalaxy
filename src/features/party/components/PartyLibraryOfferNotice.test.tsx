/** The guest's notice: stays with its two answers, says what went wrong and when it is over. */
// @vitest-environment happy-dom
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { PartyRoomState } from '../../../modules/party';
import { PartyLibraryOfferNotice } from './PartyLibraryOfferNotice';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key.replace('party.libraryOffer.', '') }),
}));

const hook = vi.hoisted(() => ({
  received: null as object | null,
  look: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock('../../../modules/party', () => ({ useLibraryOffer: () => hook }));

const show = mountForTests();
const room = { roomId: 'R', players: [{ id: 'h', name: 'Hana' }] } as PartyRoomState;
const open = (received: object | null) => {
  hook.received = received;
  return show(
    <MemoryRouter>
      <PartyLibraryOfferNotice room={room} />
    </MemoryRouter>,
  );
};
const offered = { hostId: 'h', state: 'offered', failure: null };
const labels = () => [...document.querySelectorAll('button')].map((b) => b.textContent);
const press = (label: string) =>
  act(async () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click(),
  );

beforeEach(() => {
  hook.look.mockReset().mockResolvedValue(false);
  hook.dismiss.mockReset();
});

it('shows nothing without an offer', async () => {
  await open(null);
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it('asks "Look" or "Not now"', async () => {
  await open(offered);
  expect(labels()).toEqual(['notNow', 'look']);
  await press('look');
  expect(hook.look).toHaveBeenCalled();
  await press('notNow');
  expect(hook.dismiss).toHaveBeenCalled();
});

it('says why it failed and offers another try', async () => {
  await open({ ...offered, failure: { why: 'ownHostDown' } });
  expect(document.body.textContent).toContain('ownHostDown');
  expect(labels()).toEqual(['notNow', 'retry']);
});

it('leaves only OK for a withdrawn offer', async () => {
  await open({ ...offered, state: 'withdrawn' });
  expect(document.body.textContent).toContain('withdrawn');
  expect(labels()).toEqual(['ok']);
});
