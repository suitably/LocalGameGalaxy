/**
 * On a phone the Calibrate button keeps its width and the label beside it wraps (#2405).
 * happy-dom has no layout: this checks the rules, not the measured padding.
 */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { SettingsProvider } from '../hooks/SettingsContext';
import { AudioSettingsSection } from './AudioSettingsSection';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const show = mountForTests();

it('the Calibrate button does not shrink into its padding', async () => {
  await show(
    <SettingsProvider>
      <AudioSettingsSection
        settings={{ micLatency: 40 } as never}
        onUpdateSetting={() => {}}
        visibleKeys={['micLatency']}
      />
    </SettingsProvider>,
  );
  const button = [...document.querySelectorAll('button')].find(
    (el) => el.textContent === 'melodiq.settings_panel.calibrate',
  )!;
  expect(getComputedStyle(button).flexShrink).toBe('0');
  expect(getComputedStyle(button.parentElement!).gap).toBe('16px');
});
