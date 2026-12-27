/** Text fields keep their name while somebody types; a placeholder does not (#1657). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { firstFieldName } from '../../../lib/testing/firstFieldName';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { ModernScoreAdjuster } from './ModernScoreAdjuster';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string, o?: { name?: string }) => `${key} ${o?.name}` }),
}));

const show = mountForTests();

it('card points name the player', async () => {
  await show(
    <ModernScoreAdjuster playerName="Anna" currentTotal={0} delta={5} onChange={() => {}} />,
  );
  expect(firstFieldName()).toBe('games.cards.points_for Anna');
});
