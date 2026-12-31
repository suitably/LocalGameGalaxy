// @vitest-environment happy-dom
/** The label of the name field must not lie on the heading of the card (#2371). */
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../lib/testing/mountForTests';
import { PlayerManagerCard } from './index';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();

it.each([
  ['the default description', undefined, 'lobby.playersSetupDesc'],
  ['an own description', 'Who plays?', 'Who plays?'],
  ['no description', '', 'lobby.playersTitle (0)'],
])(
  'keeps 16px between the text above the name field and the field with %s',
  async (_, text, shown) => {
    await show(
      <PlayerManagerCard
        players={[]}
        onAddPlayer={() => true}
        onRemovePlayer={() => {}}
        onRenamePlayer={() => {}}
        description={text}
      />,
    );
    const above = document.querySelector('.MuiStack-root')!.previousElementSibling!;
    expect(above.textContent).toBe(shown);
    expect(getComputedStyle(above).marginBottom).toBe('16px');
  },
);
