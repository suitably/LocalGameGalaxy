/** Fields and sliders of the settings have a name (#1658). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { WidgetJsonEditor } from './WidgetJsonEditor';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();
const field = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`);

it('JSON of a table widget', async () => {
  await show(<WidgetJsonEditor widget={{ id: 'w' } as never} onApply={() => {}} />);
  expect(field('games.tabletop.editor.json')?.matches('textarea')).toBe(true);
});
