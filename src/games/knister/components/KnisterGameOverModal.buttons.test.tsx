// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { dialogButtons } from '../../../lib/testing/dialogButtons';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { KnisterGameOverModal } from './KnisterGameOverModal';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mount = mountForTests();

it('has "Play again" last and as the main button, in the order the theme stacks (#2376)', async () => {
  await mount(
    <KnisterGameOverModal
      open
      players={[]}
      highScore={0}
      ownScore={null}
      onNewGame={() => {}}
      onClose={() => {}}
    />,
  );
  expect(dialogButtons()).toEqual(['common.close: text', 'games.knister.play_again: contained']);
  // An own direction would not reach phones, where the theme's `column-reverse` wins.
  const actions = document.querySelector('.MuiDialogActions-root')!;
  expect(getComputedStyle(actions).flexDirection).not.toBe('column');
});
