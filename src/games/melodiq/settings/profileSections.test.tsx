/** The card has the title; the profiles inside it have no second one (#2381). */
// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { GameSettingsSections } from '../../../components/settings/GameSettingsSections';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { definition } from '../definition';
import { SettingsProvider } from '../hooks/SettingsContext';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();

it.each([
  ['profiles', 'host', 'melodiq.profiles.new_user'],
  ['client', 'client', 'melodiq.color'],
] as const)(
  'the %s card has one heading',
  async (id, audience, content) => {
    await Promise.all([import('./MelodiqProfilesSection'), import('./MelodiqClientSection')]);
    const sections = definition.settings!.sections.filter((section) => section.id === id);
    await show(
      <SettingsProvider>
        <GameSettingsSections sections={sections} audience={audience} />
      </SettingsProvider>,
    );
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(document.body.textContent).toContain(content);
    }, 20_000);
    // The variants of a title; the small captions above a control are subtitles
    const headings = [...document.querySelectorAll('.MuiTypography-h5, .MuiTypography-h6')];
    expect(headings.map((h) => h.textContent)).toEqual([`settings.sections.${id}`]);
  },
  30_000,
);
