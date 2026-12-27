/** Dialogs without a title bar still say what they are for (#1659). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { openDialogName } from '../../../lib/testing/dialogName';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { RoundSuccessModal } from './RoundSuccessModal';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();

it('the solved round is named after its headline', async () => {
  await show(
    <RoundSuccessModal open word="Haus" roundNumber={1} guessesCount={1} onNextRound={() => {}} />,
  );
  expect(openDialogName()).toBe('guessart.correctCelebration');
});
