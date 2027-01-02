/** Fields and sliders of the settings have a name (#1658). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { TabletopCompanionConfig } from './TabletopCompanionConfig';

vi.mock('react-i18next', async (original) => {
  // One `t` for all renders, as in the app: with a new one each time the page loads again and again.
  const t = (key: string) => key;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t, i18n: { language: 'en' } }),
  };
});
vi.mock('../../../../lib/companion/companionHttp', async (original) => ({
  ...(await original<typeof import('../../../../lib/companion/companionHttp')>()),
  companionRequest: vi.fn().mockResolvedValue(null),
}));

const show = mountForTests();
const field = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`);

it('game directory', async () => {
  await show(<TabletopCompanionConfig />);
  expect(field('settings.companion_tabletop_dir_title')?.matches('input')).toBe(true);
});
