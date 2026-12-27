/** Dialogs without a title bar still say what they are for (#1659). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { openDialogName } from '../../lib/testing/dialogName';
import { mountForTests } from '../../lib/testing/mountForTests';
import { LocalPlayersDialog } from './index';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();
const nothing = () => {};

it('the players on this device have a name', async () => {
  await show(
    <LocalPlayersDialog
      open
      names={['A']}
      onApply={nothing}
      onRename={nothing}
      onClose={nothing}
    />,
  );
  expect(openDialogName()).toBe('common.passAndPlay.playersTitle');
});
