/** Text fields keep their name while somebody types; a placeholder does not (#1657). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { firstFieldName } from '../../../lib/testing/firstFieldName';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { EditGameDialog } from './EditGameDialog';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();
const game = { id: 'g', name: 'Friday', players: [{ id: 'a', name: 'Anna' }] } as never;

it.each([
  ['the host', true, 'guessart.gameName'],
  ['guests', false, 'guessart.localGameNameLabel'],
])('game name for %s', async (_, isHost, name) => {
  await show(
    <EditGameDialog open onClose={() => {}} game={game} isHost={isHost} onSave={async () => {}} />,
  );
  expect(firstFieldName()).toBe(name);
});
