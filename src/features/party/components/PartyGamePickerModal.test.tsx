// @vitest-environment happy-dom
/** #1595: own games that could not be loaded are not "no games imported". */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listUserGames } from '../../../lib/catalog/views';
import type { UserGameSummary } from '../../../lib/catalog/types';
import { PartyGamePickerModal } from './PartyGamePickerModal';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../lib/catalog/views', () => ({
  listUserGames: vi.fn(),
  partyPickerEntries: () => [],
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const list = vi.mocked(listUserGames);
const game: UserGameSummary = {
  id: 'g',
  name: 'My game',
  minPlayers: 2,
  maxPlayers: 4,
  cardCount: 0,
  supportedModes: ['party_multi_device'],
};
const text = () => document.body.textContent;
const press = (selector: string, label: string) =>
  act(async () => {
    const found = [...document.querySelectorAll<HTMLElement>(selector)];
    found.find((el) => el.textContent === label)!.click();
  });
let root: Root;
const show = (open: boolean) =>
  act(async () =>
    root.render(<PartyGamePickerModal open={open} onClose={() => {}} onSelectGame={() => {}} />),
  );

beforeEach(async () => {
  list.mockReset();
  root = createRoot(document.createElement('div'));
  await show(true);
});
afterEach(() => act(() => root.unmount()));

it('says that the own games could not be loaded and loads them again', async () => {
  list.mockRejectedValueOnce(new Error('blocked'));
  await press('[role=tab]', 'party.tab_custom');
  expect(text()).toContain('party.custom_tabletop_failed');
  expect(text()).not.toContain('party.no_custom_tabletop');

  list.mockResolvedValueOnce([game]);
  await press('button', 'common.retry');
  expect(text()).toContain('My game');
  expect(text()).not.toContain('party.custom_tabletop_failed');
});

it('says that nothing was imported only when that is so', async () => {
  list.mockResolvedValueOnce([{ ...game, supportedModes: ['solo'] }]);
  await press('[role=tab]', 'party.tab_custom');
  expect(text()).toContain('party.no_custom_tabletop');
});

it('shows the loading state, not the old list, when it opens again', async () => {
  list.mockResolvedValueOnce([game]);
  await press('[role=tab]', 'party.tab_custom');
  await show(false);
  list.mockReturnValueOnce(new Promise(() => {}));
  await show(true);
  expect(text()).toContain('party.tab_custom');
  expect(text()).not.toContain('My game');
});
