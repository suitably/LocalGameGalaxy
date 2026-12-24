// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sessionStorageSafe, STORAGE_KEYS } from '../../../../lib/storage';
import type { RoomPlayer } from '../../../../modules/party';
import { getScript } from '../logic/scriptRegistry';
import type { SessionPlayer } from '../logic/session';
import { RoomSetup } from './RoomSetup';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const screen = vi.hoisted(() => ({ phone: false, shortLandscape: false }));
vi.mock('../../../../hooks/useBreakpoint', () => ({
  useIsPhone: () => screen.phone,
  useIsShortLandscape: () => screen.shortLandscape,
}));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const player = (id: string, seat: number): RoomPlayer => ({
  id,
  name: id,
  seat,
  isHost: id === 'Host',
});
const three = ['Host', 'Anna', 'Ben'].map(player);
let unmount = () => {};
let started: string[] | undefined;

function open(roster = three) {
  unmount();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  unmount = () => {
    act(() => root.unmount());
    host.remove();
    unmount = () => {};
  };
  started = undefined;
  act(() =>
    root.render(
      <RoomSetup
        script={getScript('schwimmen')!}
        roster={roster}
        isHost
        options={{}}
        onOptionsChange={() => {}}
        onStart={(players: SessionPlayer[]) => (started = players.map((p) => p.name))}
      />,
    ),
  );
  return host;
}

function deal(host: HTMLElement) {
  const button = [...host.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('setup.start'),
  );
  act(() => button!.click());
  return started;
}

const choose = (host: HTMLElement, value: 'play' | 'table') =>
  act(() => host.querySelector<HTMLInputElement>(`input[value="${value}"]`)!.click());

beforeEach(() => {
  Object.assign(screen, { phone: false, shortLandscape: false });
  sessionStorageSafe.remove(STORAGE_KEYS.TABLETOP_HOST_SEAT);
});
afterEach(() => unmount());

it('deals the host in on a phone, however many guests there are (#1375)', () => {
  screen.phone = true;
  expect(deal(open())).toEqual(['Host', 'Anna', 'Ben']);
  expect(deal(open(three.slice(0, 2)))).toEqual(['Host', 'Anna']);
});

it('deals the host in on a phone held sideways', () => {
  screen.shortLandscape = true;
  expect(deal(open())).toEqual(['Host', 'Anna', 'Ben']);
});

it('a large screen is the table once the guests are enough', () => {
  expect(deal(open())).toEqual(['Anna', 'Ben']);
  expect(deal(open(three.slice(0, 2)))).toEqual(['Host', 'Anna']);
});

it('remembers the choice for the next game, on a phone and on a large screen', () => {
  choose(open(), 'play');
  expect(deal(open())).toEqual(['Host', 'Anna', 'Ben']);

  screen.phone = true;
  choose(open(), 'table');
  expect(deal(open())).toEqual(['Anna', 'Ben']);
});

it("taking the host's own chip out makes the device the table", () => {
  screen.phone = true;
  const host = open();
  const chip = [...host.querySelectorAll('.MuiChip-root')].find((c) => c.textContent === 'Host');
  act(() =>
    chip!
      .querySelector('.MuiChip-deleteIcon')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true })),
  );
  expect(host.querySelector<HTMLInputElement>('input[value="table"]')!.checked).toBe(true);
  expect(deal(host)).toEqual(['Anna', 'Ben']);
  choose(host, 'play');
  expect(deal(host)).toEqual(['Host', 'Anna', 'Ben']);
});

it('a host who only watches in this room is not asked', () => {
  screen.phone = true;
  const host = open(three.slice(1));
  expect(host.querySelector('input[type="radio"]')).toBeNull();
  expect(deal(host)).toEqual(['Anna', 'Ben']);
});
