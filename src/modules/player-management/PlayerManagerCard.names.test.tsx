/** Text fields keep their name while somebody types; a placeholder does not (#1657). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { firstFieldName } from '../../lib/testing/firstFieldName';
import { mountForTests } from '../../lib/testing/mountForTests';
import { PlayerManagerCard } from './index';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();

it('new player', async () => {
  await show(
    <PlayerManagerCard
      players={[]}
      onAddPlayer={() => true}
      onRemovePlayer={() => {}}
      onRenamePlayer={() => {}}
    />,
  );
  expect(firstFieldName()).toBe('lobby.playerName');
});
