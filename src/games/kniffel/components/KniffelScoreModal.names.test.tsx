/** Dialogs without a title bar still say what they are for (#1659). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { openDialogName } from '../../../lib/testing/dialogName';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { KniffelScoreModal } from './KniffelScoreModal';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();

it('the score dialog is named after its category', async () => {
  await show(
    <KniffelScoreModal
      cell={{ playerIdx: 0, category: 'chance' }}
      players={[{ id: 'a', name: 'Anna', scores: {} }] as never}
      showDice={false}
      possibleScores={{ chance: 5 } as never}
      onConfirm={() => {}}
      onClose={() => {}}
    />,
  );
  expect(openDialogName()).toBe('games.kniffel.cat.chance');
});
