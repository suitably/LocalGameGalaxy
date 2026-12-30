/** The admin phone shows the host's settings in the host's groups and order (#2365). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { DEFAULT_SETTINGS } from '../hooks/settingsStorage';
import { RemoteHostSettingsModal } from './RemoteHostSettingsModal';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
vi.mock('../phoneClientContext', () => ({
  useClientEngine: () => ({ isHostSettingsOpen: true, setHostSettingsOpen: () => {} }),
}));
vi.mock('../hooks/useRemoteHostSettings', () => ({
  useRemoteHostSettings: () => ({ settings: DEFAULT_SETTINGS, set: () => {} }),
}));

const show = mountForTests();

it('has a heading per group, the volumes first', async () => {
  await show(<RemoteHostSettingsModal room={null} />);
  const groups = [...document.querySelectorAll('h3')].map((h) => h.parentElement?.textContent);
  expect(groups).toHaveLength(3);
  expect(groups[0]).toMatch(/^melodiq\.settings_panel\.sections\.sound.*master_volume/);
  expect(groups[1]).toMatch(/^melodiq\.settings_panel\.sections\.lyrics.*lyrics_scale/);
  expect(groups[2]).toMatch(/^melodiq\.settings_panel\.sections\.screen.*show_pitch/);
});
