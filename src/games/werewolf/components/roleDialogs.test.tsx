/** Dialogs without a title bar still say what they are for (#1659). */
// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { openDialogName, pressButton } from '../../../lib/testing/dialogName';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
import { GameSetup } from './GameSetup';
import { RoleDescriptionDialog } from './setup/RoleDescriptionDialog';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();
const nothing = () => {};

it('the role description is named after the role', async () => {
  await show(<RoleDescriptionDialog role={DEFAULT_ROLES[0]} onClose={nothing} />);
  expect(openDialogName()).toBe(`games.werewolf.roles.${DEFAULT_ROLES[0].id}`);
});

it('the role editor has a name', async () => {
  await show(
    <GameSetup
      players={[]}
      onAddPlayer={() => true}
      onRemovePlayer={nothing}
      onRenamePlayer={nothing}
      onClearAllPlayers={nothing}
      onStartGame={nothing}
      customRoles={[]}
      onSaveCustomRoles={nothing}
    />,
  );
  await act(async () => pressButton('games.werewolf.editor.title'));
  expect(openDialogName()).toBe('games.werewolf.editor.title');
});
